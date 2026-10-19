import { z } from 'zod';
import { areaSchema, letterSchema } from '../../lib/validation';

// Public-safe structure: correctness lives in a separate database column.
export const contentSchema = z.object({
  title: z.string().min(1), context: z.string().nullable(),
  introduction: z.string().nullable(),
  alternatives: z.array(z.object({
    letter: letterSchema, text: z.string().nullable(), file: z.string().nullable(),
  }).strict()).length(5).refine(a => new Set(a.map(x => x.letter)).size === 5),
  files: z.array(z.string()),
}).strict().refine(q => Boolean(q.context?.trim() || q.introduction?.trim()), 'Questão sem enunciado.')
  .refine(q => q.alternatives.every(a => Boolean(a.text?.trim() || a.file)), 'Alternativa vazia.');

export type QuestionContent = z.infer<typeof contentSchema>;
export class QuestionReviewError extends Error {}
export type NormalizedQuestion = {
  externalKey: string; year: number; index: number; language: string;
  area: z.infer<typeof areaSchema>; content: QuestionContent; correctKey: string; sourceUrl: string;
};

export const areaMap = {
  linguagens: 'LINGUAGENS', 'ciencias-humanas': 'HUMANAS',
  'ciencias-natureza': 'NATUREZA', matematica: 'MATEMATICA',
} as const;

export interface QuestionProvider {
  listExams(): Promise<{ year: number; languages: string[] }[]>;
  listQuestionRefs(year: number): Promise<{ index: number; language: string | null; discipline: string | null }[]>;
  getQuestion(year: number, index: number, language: string | null): Promise<NormalizedQuestion>;
}
