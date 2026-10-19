import type { Area } from '@prisma/client';

// ENEM.dev's imported regular exams use the blue booklet numbering. This
// mapping is provider-specific; never apply it to arbitrary or PPL questions.
// 2009 reverses the first two blocks compared with 2010–2016.
export function blueBookletArea(year: number, index: number): Area | null {
  if (year < 2009 || year > 2023 || index < 1 || index > 180 || !Number.isInteger(index)) return null;
  const layout: Area[] = year === 2009 ? ['NATUREZA', 'HUMANAS', 'LINGUAGENS', 'MATEMATICA']
    : year < 2017 ? ['HUMANAS', 'NATUREZA', 'LINGUAGENS', 'MATEMATICA'] : ['LINGUAGENS', 'HUMANAS', 'NATUREZA', 'MATEMATICA'];
  return layout[Math.floor((index - 1) / 45)];
}

export const QUALITY_SOURCES = [
  'https://www.gov.br/inep/pt-br/areas-de-atuacao/avaliacao-e-exames-educacionais/enem/provas-e-gabaritos',
  'https://www.ifsc.edu.br/conteudo-aberto/-/asset_publisher/1UWKZAkiOauK/content/12-11-inep-divulga-gabarito-oficial-do-en-2/30681',
  'https://download.inep.gov.br/educacao_basica/enem/provas/2010/AZUL_Domingo_GAB.pdf',
  'https://download.inep.gov.br/enem/provas_e_gabaritos/2023_PV_impresso_D2_CD8_superampliada.pdf',
];
