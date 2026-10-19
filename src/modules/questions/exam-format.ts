import type { Area } from '@prisma/client';

export function dayAreas(year: number, day: 1 | 2): Area[] {
  if (year < 2017) return day === 1 ? ['HUMANAS', 'NATUREZA'] : ['LINGUAGENS', 'MATEMATICA'];
  return day === 1 ? ['LINGUAGENS', 'HUMANAS'] : ['NATUREZA', 'MATEMATICA'];
}

export const presetNames = ['custom', 'day1', 'day2', 'linguagens45', 'humanas45', 'natureza45', 'matematica45'] as const;

export function examPresets(year: number) {
  return [
    { id: 'day1', label: 'Dia 1 do ENEM — 90 questões', areas: dayAreas(year, 1), questionCount: 90, durationMin: year >= 2017 ? 330 : 270 },
    { id: 'day2', label: 'Dia 2 do ENEM — 90 questões', areas: dayAreas(year, 2), questionCount: 90, durationMin: year >= 2018 ? 300 : year === 2017 ? 270 : 330 },
    ...(['LINGUAGENS', 'HUMANAS', 'NATUREZA', 'MATEMATICA'] as const).map(area => ({
      id: `${area.toLowerCase()}45`, label: `${{ LINGUAGENS: 'Linguagens', HUMANAS: 'Ciências Humanas', NATUREZA: 'Ciências da Natureza', MATEMATICA: 'Matemática' }[area]} · 45 questões`,
      areas: [area], questionCount: 45, durationMin: 150,
    })),
  ];
}
