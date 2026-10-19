import type { Area, Prisma } from '@prisma/client';
import { dayAreas } from './exam-format';
import { subjects } from './taxonomy';

export type CatalogFilter = { years: number[]; areas?: Area[]; day?: 1 | 2; language: string; subject?: string; topics?: string[] };
export function filterAreas(input: CatalogFilter): Area[] {
  return input.day ? [...new Set(input.years.flatMap(year => dayAreas(year, input.day!)))] : input.areas ?? [];
}
export function catalogWhere(input: CatalogFilter): Prisma.QuestionWhereInput {
  return { provider: 'enem-dev', isAvailable: true,
    ...((input.subject || input.topics?.length) ? { classification: { status: { in: ['APPROVED', 'AUTOMATIC'] },
      AND: [...(input.subject ? [{ topicIds: { hasSome: subjects.find(s => s.id === input.subject)!.topics.map(t => t.id) } }] : []),
        ...(input.topics?.length ? [{ topicIds: { hasSome: input.topics } }] : [])] } } : {}),
    language: { in: input.language === 'none' ? ['none'] : ['none', input.language] },
    ...(input.day ? { OR: input.years.map(year => ({ year, area: { in: dayAreas(year, input.day!) } })) }
      : { year: { in: input.years }, ...(input.areas?.length ? { area: { in: input.areas } } : {}) }) };
}

export function areaQuotas(areas: Area[], questionCount: number) {
  return areas.map((area, index) => ({ area, required: Math.floor(questionCount / areas.length) + (index < questionCount % areas.length ? 1 : 0) }));
}
