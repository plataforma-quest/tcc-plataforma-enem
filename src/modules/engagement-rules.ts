import type { RewardCategory } from '@prisma/client';
import { addDays } from '../lib/study-time';
import { subjects } from './questions/taxonomy';

export const STUDY_GOAL = { questions: 5, focusMs: 600000 };
export const milestones = [
  { days: 3, title: 'Primeiro diálogo', xp: 10 },
  { days: 7, title: 'Aprendiz da constância', xp: 20 },
  { days: 14, title: 'Caminho da reflexão', xp: 35 },
  { days: 30, title: 'Cultivo da sabedoria', xp: 75 },
  { days: 60, title: 'Guardião do conhecimento', xp: 150 },
  { days: 100, title: 'Horizontes de saber', xp: 250 },
];
export const rewardDefinitions: { code: string; category: RewardCategory; title: string; description: string; target: number; xp: number; unit: string }[] = [
  { code: 'JOIN_AGORA', category: 'SPECIAL', title: 'O conhecimento se compartilha', description: 'Crie ou participe de uma Ágora. Recompensa única.', target: 1, xp: 10, unit: 'Ágora' },
  { code: 'VALID_INVITE', category: 'SPECIAL', title: 'Novas vozes', description: 'Convide um novo estudante que responda 10 questões diferentes em pelo menos 2 dias. A conta precisa ter 24 horas. Recompensa única, validada na área Comunidade.', target: 1, xp: 25, unit: 'convite válido' },
  { code: 'DAILY_QUESTIONS', category: 'DAILY', title: 'Uma descoberta de cada vez', description: 'Responda 10 questões diferentes e finalize o treino.', target: 10, xp: 10, unit: 'questões' },
  { code: 'DAILY_CONSECUTIVE', category: 'DAILY', title: 'Linha de raciocínio', description: 'Acerte 5 questões diferentes em sequência, na ordem dos cadernos finalizados.', target: 5, xp: 10, unit: 'acertos seguidos' },
  { code: 'DAILY_FOCUS', category: 'DAILY', title: 'Tempo para pensar', description: 'Acumule 30 minutos de foco confirmado hoje.', target: 30, xp: 10, unit: 'minutos' },
  { code: 'DAILY_SUBJECTS', category: 'DAILY', title: 'Pontes do conhecimento', description: 'Responda questões de 2 disciplinas classificadas diferentes.', target: 2, xp: 10, unit: 'disciplinas' },
  { code: 'WEEKLY_FOCUS', category: 'WEEKLY', title: 'O tempo cultiva o saber', description: 'Acumule 5 horas de foco confirmado nesta semana.', target: 300, xp: 40, unit: 'minutos' },
  { code: 'WEEKLY_QUESTIONS', category: 'WEEKLY', title: 'Caderno de descobertas', description: 'Responda 100 questões diferentes nesta semana.', target: 100, xp: 40, unit: 'questões' },
  { code: 'WEEKLY_DAYS', category: 'WEEKLY', title: 'O hábito de aprender', description: 'Alcance a meta de estudo em 5 dias diferentes nesta semana.', target: 5, xp: 30, unit: 'dias de estudo' },
  { code: 'WEEKLY_ACCURACY', category: 'WEEKLY', title: 'Pensar com clareza', description: 'Alcance 70% de acertos em pelo menos 20 questões diferentes. Vale a primeira resposta de cada questão na semana.', target: 70, xp: 25, unit: '% de acertos' },
  { code: 'DAILY_GOAL', category: 'GOAL', title: 'Seu passo de hoje', description: 'Responda 5 questões diferentes ou confirme 10 minutos de foco.', target: 1, xp: 5, unit: 'meta diária' },
  { code: 'DAILY_PRESENCE', category: 'PRESENCE', title: 'Um encontro com o saber', description: 'Uma pequena recompensa por passar pela Noesis. Presença não mantém a sequência de estudo.', target: 1, xp: 1, unit: 'presença' },
  { code: 'FIRST_SIMULADO', category: 'SPECIAL', title: 'O primeiro caderno', description: 'Finalize seu primeiro treino ou simulado com pelo menos 5 respostas.', target: 1, xp: 15, unit: 'caderno' },
  { code: 'FIFTY_QUESTIONS', category: 'SPECIAL', title: 'Curiosidade em movimento', description: 'Responda 50 questões diferentes ao longo da sua jornada.', target: 50, xp: 25, unit: 'questões' },
  ...milestones.map(m => ({ code: `STREAK_${m.days}`, category: 'STREAK' as const, title: m.title,
    description: `Estude durante ${m.days} dias em uma sequência. Dias protegidos preservam o caminho, sem aumentar a contagem.`, target: m.days, xp: m.xp, unit: 'dias de estudo' })),
];
export const definitionByCode = new Map(rewardDefinitions.map(d => [d.code, d]));

type Answer = { questionId: string | null; isCorrect: boolean | null; topicIds: string[]; area: string | null };
const subjectByTopic = new Map(subjects.flatMap(s => s.topics.map(t => [t.id, s.id] as const)));
export function answerMetrics(answers: Answer[]) {
  // The first answer in the period counts. Repeating a question cannot improve
  // a mission's accuracy, consecutive run or number of different subjects.
  const seen = new Set<string>(), disciplines = new Set<string>();
  let correct = 0, run = 0, bestRun = 0;
  for (const answer of answers) {
    if (!answer.questionId || seen.has(answer.questionId)) continue;
    seen.add(answer.questionId);
    if (answer.isCorrect) { correct++; run++; bestRun = Math.max(bestRun, run); } else run = 0;
    const discipline = answer.topicIds.map(id => subjectByTopic.get(id)).find(Boolean) ?? (answer.area === 'MATEMATICA' ? 'matematica' : null);
    if (discipline) disciplines.add(discipline);
  }
  return { answered: seen.size, correct, bestRun, subjects: disciplines.size, accuracy: seen.size ? Math.floor(correct / seen.size * 100) : 0 };
}

export function streakMetrics(studiedDays: string[], protectedDays: string[], today: string) {
  const studied = new Set(studiedDays.filter(day => day <= today)), protectedSet = new Set(protectedDays.filter(day => day <= today));
  const all = [...new Set([...studied, ...protectedSet])].sort();
  let length = 0, longest = 0, previous: string | null = null;
  const lengths = new Map<string, number>();
  for (const day of all) {
    if (previous && addDays(previous, 1) !== day) length = 0;
    if (studied.has(day)) length++;
    lengths.set(day, length); longest = Math.max(longest, length); previous = day;
  }
  const todayComplete = studied.has(today), yesterday = addDays(today, -1);
  return { current: lengths.get(todayComplete ? today : yesterday) ?? 0, longest, todayComplete,
    beforeMissedDay: lengths.get(addDays(today, -2)) ?? 0, yesterdayComplete: studied.has(yesterday) || protectedSet.has(yesterday) };
}
