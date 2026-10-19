import { z } from 'zod';
import { presetNames } from '../modules/questions/exam-format';
import { subjectSchema, topicIdsSchema, validTopicSubject } from '../modules/questions/taxonomy';

export const idSchema = z.string().uuid();
export const areaSchema = z.enum(['LINGUAGENS', 'HUMANAS', 'NATUREZA', 'MATEMATICA']);
export const letterSchema = z.enum(['A', 'B', 'C', 'D', 'E']);
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
export const passwordSchema = z.string().min(8).refine(s => Buffer.byteLength(s, 'utf8') <= 72,
  'A senha deve ter no máximo 72 bytes UTF-8.');
export const emailSchema = z.string().trim().email().max(254).transform(s => s.toLowerCase());
export const nameSchema = z.string().trim().min(2).max(120);
export const simuladoSchema = z.object({
  title: z.string().trim().min(1).max(120).default('Simulado ENEM'),
  year: z.number().int().min(2009).max(2100).optional(),
  years: z.array(z.number().int().min(2009).max(2100)).min(1).max(100).refine(a => new Set(a).size === a.length, 'Anos repetidos.').optional(),
  areas: z.array(areaSchema).min(1).max(4).refine(a => new Set(a).size === a.length, 'Áreas repetidas.').optional(),
  day: z.union([z.literal(1), z.literal(2)]).optional(),
  completeExam: z.boolean().optional(),
  subject: subjectSchema.optional(),
  topics: topicIdsSchema.refine(ids => ids.length > 0, 'Selecione conteúdos.').optional(),
  language: z.enum(['ingles', 'espanhol', 'none']).default('none'),
  questionCount: z.number().int().min(1).max(90).optional(),
  durationMin: z.number().int().min(1).max(330).optional(),
  orderMode: z.enum(['random', 'official']).default('random'),
  preset: z.enum(presetNames).default('custom'),
}).strict().superRefine((input, ctx) => {
  if (!validTopicSubject(input)) ctx.addIssue({ code: 'custom', path: ['topics'], message: 'Conteúdo incompatível com a disciplina selecionada.' });
  if (Boolean(input.year) === Boolean(input.years)) ctx.addIssue({ code: 'custom', path: ['years'], message: 'Informe year ou years, exclusivamente.' });
  if (input.preset === 'custom') {
    if (!input.day && !input.areas?.length) ctx.addIssue({ code: 'custom', path: ['areas'], message: 'Selecione áreas ou um dia.' });
    if (input.day && input.areas) ctx.addIssue({ code: 'custom', path: ['areas'], message: 'Use áreas ou dia, exclusivamente.' });
    for (const field of ['questionCount', 'durationMin'] as const) if (input[field] === undefined) ctx.addIssue({ code: 'custom', path: [field], message: 'Campo obrigatório no modo personalizado.' });
  } else if (input.day) ctx.addIssue({ code: 'custom', path: ['day'], message: 'O preset já define o dia/área.' });
});
