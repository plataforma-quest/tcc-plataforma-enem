import { parseArgs } from 'node:util';
import { mkdir, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { z } from 'zod';
import { loadConfig } from '../config';
import { EnemProvider } from '../modules/questions/enem-provider';
import { importQuestions, type ImportReport } from '../modules/questions/import';
import { localSourceRequest } from '../modules/questions/local-source';
import { archiveMedia } from '../modules/questions/media';
import { execFileSync } from 'node:child_process';

async function main() {
  const config = loadConfig();
  const { values } = parseArgs({ options: {
    all: { type: 'boolean', default: false }, refresh: { type: 'boolean', default: false },
    year: { type: 'string' }, limit: { type: 'string' }, language: { type: 'string' },
    'source-dir': { type: 'string' },
    'from-year': { type: 'string' }, 'to-year': { type: 'string' }, 'source-version': { type: 'string' },
  } });
  const range = Boolean(values['from-year'] || values['to-year']);
  if (values.all && (values.year || values.limit || range)) throw new Error('Use --all sem --year, --limit ou intervalo.');
  if (range && (values.year || values.limit || !values['from-year'] || !values['to-year'])) throw new Error('Informe --from-year e --to-year juntos, sem --year/--limit.');
  const from = range ? z.coerce.number().int().min(2009).max(2100).parse(values['from-year']) : undefined;
  const to = range ? z.coerce.number().int().min(2009).max(2100).parse(values['to-year']) : undefined;
  if (from !== undefined && to !== undefined && from > to) throw new Error('O ano inicial deve ser menor ou igual ao final.');
  const input = z.object({ year: z.coerce.number().int().min(2009).max(2100),
    limit: z.coerce.number().int().min(1).max(200), language: z.enum(['ingles', 'espanhol', 'none', 'all']),
  }).parse({ year: values.year ?? 2023, limit: values.limit ?? 40, language: values.language ?? (values.all || range ? 'all' : 'ingles') });
  const db = new PrismaClient({ datasources: { db: { url: config.databaseUrl } } });
  const request = values['source-dir'] ? localSourceRequest(values['source-dir']) : fetch;
  const provider = new EnemProvider(request, values['source-dir'] ? 0 : 1100, values['source-dir'] ? 0 : 3);
  const reports: ImportReport[] = [];
  const reportPath = path.resolve('storage/import-report.json');
  const startedAt = new Date().toISOString();
  const version = values['source-version'] ?? (values['source-dir'] ? execFileSync('git', ['rev-parse', 'HEAD'], { cwd: path.resolve(values['source-dir']), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() : null);
  const source = { type: values['source-dir'] ? 'official_dataset' : 'api', version,
    url: values['source-dir'] ? 'https://github.com/yunger7/enem-api' : 'https://api.enem.dev/v1', language: input.language };
  const save = async (status: string, error?: string) => {
    await mkdir(path.dirname(reportPath), { recursive: true });
    await writeFile(`${reportPath}.tmp`, JSON.stringify({ status, source, startedAt, updatedAt: new Date().toISOString(), reports, error }, null, 2));
    await rename(`${reportPath}.tmp`, reportPath);
  };
  try {
    await db.$connect();
    const available = await provider.listExams();
    const years = values.all || range ? available.map(exam => exam.year).filter(year => !range || (year >= from! && year <= to!)).sort((a, b) => b - a) : [input.year];
    if (!years.length) throw new Error('Nenhum ano disponível neste intervalo.');
    await save('running');
    for (const year of years) {
      const language = (values.all || range) && !['all', 'none'].includes(input.language) && !available.find(exam => exam.year === year)!.languages.includes(input.language) ? 'none' : input.language;
      console.log(`Importando ENEM ${year}${values.all ? ' · todos os idiomas · retomada automática' : ''}…`);
      let lastLogged = -1;
      const report = await importQuestions(db, provider, {
        year, limit: values.all || range ? undefined : input.limit, language,
        mediaDir: config.mediaDir, resume: Boolean(values.all || range) && !values.refresh, verifiedLayout: true,
        archive: (content, directory) => archiveMedia(content, directory, request),
        onProgress: async report => {
          if (reports.at(-1)?.year === year) reports[reports.length - 1] = report; else reports.push(report);
          await save('running');
          const processed = report.imported + report.existing + report.skipped;
          if (Math.floor(processed / 10) !== lastLogged) {
            lastLogged = Math.floor(processed / 10);
            console.log(`${year}: ${processed}/${report.total} · ${report.imported} importadas · ${report.existing} já existentes · ${report.skipped} rejeitadas`);
          }
        },
      });
      if (reports.at(-1)?.year !== year) reports.push(report);
      console.log(JSON.stringify(report));
    }
    await save('completed');
    console.log(`Importação concluída. Relatório: ${reportPath}`);
    if (!reports.some(report => report.imported + report.existing > 0)) process.exitCode = 1;
  } catch (error) {
    await save('failed', error instanceof Error ? error.message : 'Importação falhou.');
    throw error;
  } finally { await db.$disconnect(); }
}
main().catch(error => { console.error(error instanceof Error ? error.message : 'Importação falhou.'); process.exitCode = 1; });
