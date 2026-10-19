export const STUDY_TIME_ZONE = 'America/Sao_Paulo';
const dayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: STUDY_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
export function studyDay(date: Date): string {
  const parts = Object.fromEntries(dayFormatter.formatToParts(date).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
export function addDays(day: string, count: number) {
  const date = new Date(day + 'T12:00:00Z'); date.setUTCDate(date.getUTCDate() + count); return date.toISOString().slice(0, 10);
}
export function weekStart(day: string) {
  const weekday = new Date(day + 'T12:00:00Z').getUTCDay(); return addDays(day, -(weekday + 6) % 7);
}
// The simplified student streak counts answered questions, never visits or protected days.
export function questionStreak(days: string[], today: string) {
  const unique = [...new Set(days.filter(day => day <= today))].sort();
  let run = 0, longest = 0, previous: string | null = null;
  const lengths = new Map<string, number>();
  for (const day of unique) {
    run = previous && addDays(previous, 1) === day ? run + 1 : 1;
    longest = Math.max(longest, run); lengths.set(day, run); previous = day;
  }
  const todayComplete = lengths.has(today);
  return { current: lengths.get(todayComplete ? today : addDays(today, -1)) ?? 0, longest, todayComplete };
}
// Find the local calendar boundary instead of assuming a day always lasts 24 hours.
export function splitStudyInterval(from: Date, to: Date): { day: string; milliseconds: number }[] {
  if (to <= from) return [];
  const result: { day: string; milliseconds: number }[] = [];
  let start = from.getTime();
  while (start < to.getTime()) {
    const day = studyDay(new Date(start));
    if (studyDay(new Date(to.getTime() - 1)) === day) { result.push({ day, milliseconds: to.getTime() - start }); break; }
    let low = start, high = to.getTime();
    while (high - low > 1) { const mid = Math.floor((high + low) / 2); if (studyDay(new Date(mid)) === day) low = mid; else high = mid; }
    result.push({ day, milliseconds: high - start }); start = high;
  }
  return result;
}
