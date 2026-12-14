// Même algorithme que src/app/core/priority.service.ts (score = jours écoulés / fréquence, top 3).
export interface TaskRow {
  id: string;
  household_code: string;
  title: string;
  duration_minutes: number;
  frequency_days: number;
  room: string | null;
  last_completed_at: string | null;
  snoozed_until: string | null;
  is_active: boolean;
}

const DAY_MS = 86_400_000;
export const NEVER_DONE_SCORE = 1.2;

export function urgencyScore(t: TaskRow, now: Date): number {
  if (!t.last_completed_at) return NEVER_DONE_SCORE;
  const elapsed = Math.max(0, now.getTime() - new Date(t.last_completed_at).getTime()) / DAY_MS;
  return elapsed / t.frequency_days;
}

export function pickTask(tasks: TaskRow[], now: Date, exclude: Set<string> = new Set()): TaskRow | null {
  const pool = tasks
    .filter((t) => t.is_active && !exclude.has(t.id))
    .filter((t) => !t.snoozed_until || new Date(t.snoozed_until).getTime() <= now.getTime())
    .map((t) => ({ t, score: urgencyScore(t, now) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  if (pool.length === 0) return null;
  return pool[Math.floor(Math.random() * pool.length)].t;
}
