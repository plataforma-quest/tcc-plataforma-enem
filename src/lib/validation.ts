import { z } from 'zod';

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
  year: z.number().int().min(2009).max(2100),
  areas: z.array(areaSchema).min(1).max(4).refine(a => new Set(a).size === a.length, 'Áreas repetidas.'),
  language: z.enum(['ingles', 'espanhol', 'none']).default('none'),
  questionCount: z.number().int().min(1).max(50),
  durationMin: z.number().int().min(1).max(300),
}).strict();
