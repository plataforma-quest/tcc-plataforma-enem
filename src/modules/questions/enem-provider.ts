import { z } from 'zod';
import { HttpError } from '../../lib/http';
import { letterSchema } from '../../lib/validation';
import { areaMap, contentSchema, QuestionReviewError, type NormalizedQuestion, type QuestionProvider } from './model';

const languagesSchema = z.array(z.object({ value: z.string() }));
const examSchema = z.object({ year: z.number().int(), languages: languagesSchema });
const refsSchema = z.array(z.object({ index: z.number().int().positive(), language: z.string().nullable(), discipline: z.string().nullable() }));
const rawSchema = z.object({
  year: z.number().int(), index: z.number().int().positive(), title: z.string(),
  discipline: z.enum(['linguagens', 'ciencias-humanas', 'ciencias-natureza', 'matematica']),
  language: z.string().nullable(), context: z.string().nullable(),
  alternativesIntroduction: z.string().nullable(), files: z.array(z.string().url()),
  correctAlternative: letterSchema,
  alternatives: z.array(z.object({ letter: letterSchema, text: z.string().nullable(), file: z.string().url().nullable(), isCorrect: z.boolean() })).length(5),
});

export class EnemProvider implements QuestionProvider {
  private tail: Promise<unknown> = Promise.resolve();
  private nextRequest = 0;
  constructor(private request: typeof fetch = fetch, private delayMs = 1100, private retries = 0) {}

  private async get(path: string): Promise<unknown> {
    const pending = this.tail.then(async () => {
      for (let attempt = 0; ; attempt++) {
        const delay = this.nextRequest - Date.now();
        if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
        this.nextRequest = Date.now() + this.delayMs;
        try {
          const response = await this.request(`https://api.enem.dev/v1${path}`, {
            signal: AbortSignal.timeout(15000), redirect: 'error',
          });
          if (!response.ok) {
            if (response.status === 404) throw new HttpError(502, 'provider_missing_question', 'Questão não encontrada na fonte ENEM.');
            if (response.status === 429) {
              const retryAfter = Number(response.headers.get('Retry-After'));
              this.nextRequest = Math.max(this.nextRequest, Date.now() + (Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 10000));
            }
            throw new HttpError(503, 'provider_unavailable', 'Fonte ENEM indisponível ou limite atingido. Tente mais tarde.');
          }
          const text = await response.text();
          if (Buffer.byteLength(text) > 2000000) throw new Error('Oversized provider response');
          return JSON.parse(text) as unknown;
        } catch (error) {
          if (!(error instanceof HttpError && error.status !== 503) && attempt < this.retries) {
            this.nextRequest = Math.max(this.nextRequest, Date.now() + 1000 * 2 ** attempt);
            continue;
          }
          if (error instanceof HttpError) throw error;
          throw new HttpError(503, 'provider_unavailable', 'Não foi possível consultar a fonte ENEM.');
        }
      }
    });
    this.tail = pending.catch(() => undefined);
    return pending;
  }

  async listExams() {
    const exams = z.array(examSchema).parse(await this.get('/exams'));
    return exams.map(e => ({ year: e.year, languages: e.languages.map(l => l.value) }));
  }
  async listQuestionRefs(year: number) {
    const result = z.object({ questions: refsSchema }).parse(await this.get(`/exams/${year}`));
    // Index-based listing avoids the provider's overlapping pagination.
    return result.questions.filter((q, i, all) => all.findIndex(x => x.index === q.index && x.language === q.language) === i);
  }
  async getQuestion(year: number, index: number, language: string | null): Promise<NormalizedQuestion> {
    const query = language ? `?language=${encodeURIComponent(language)}` : '';
    const sourceUrl = `https://api.enem.dev/v1/exams/${year}/questions/${index}${query}`;
    const raw = rawSchema.parse(await this.get(`/exams/${year}/questions/${index}${query}`));
    if (raw.year !== year || raw.index !== index || raw.language !== language) throw new QuestionReviewError('Provider identity mismatch');
    if (raw.alternatives.filter(a => a.isCorrect).length !== 1 || !raw.alternatives.some(a => a.letter === raw.correctAlternative && a.isCorrect)) {
      throw new Error('Inconsistent answer key');
    }
    const content = contentSchema.parse({
      title: raw.title, context: raw.context, introduction: raw.alternativesIntroduction,
      files: raw.files, alternatives: raw.alternatives.map(({ letter, text, file }) => ({ letter, text, file })),
    });
    if (JSON.stringify(content).includes('broken-image.svg')) throw new Error('Missing essential media');
    const variant = language || 'none';
    return { externalKey: `enem-dev:enem:${year}:${index}:${variant}`, year, index,
      language: variant, area: areaMap[raw.discipline], content, correctKey: raw.correctAlternative, sourceUrl };
  }
}
