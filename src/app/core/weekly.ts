// Semaine ISO de l'objectif commun (lundi 00:00 → lundi suivant 00:00, heure de Paris)
// et totaux de points. Les deux téléphones utilisent le même fuseau : même semaine pour tous.
import { Completion } from './models';

export const WEEK_TIMEZONE = 'Europe/Paris';
const DAY_MS = 86_400_000;

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();
function zonedParts(d: Date, tz: string): ZonedParts {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formatters.set(tz, f);
  }
  const get = (type: string) => Number(f.formatToParts(d).find((p) => p.type === type)?.value);
  return { year: get('year'), month: get('month'), day: get('day'), hour: get('hour'), minute: get('minute'), second: get('second') };
}

/** Décalage du fuseau à cet instant, en ms (Paris : +1 h l'hiver, +2 h l'été). */
function offsetMs(d: Date, tz: string): number {
  const p = zonedParts(d, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - (d.getTime() - d.getMilliseconds());
}

/** Instant de minuit (heure locale du fuseau) pour la date civile UTC `civil`. */
function zonedMidnight(civil: number, tz: string): Date {
  let t = civil - offsetMs(new Date(civil), tz);
  t = civil - offsetMs(new Date(t), tz); // second passage : décalage réel à minuit (changement d'heure)
  return new Date(t);
}

/** Lundi 00:00 de la semaine ISO en cours, dans le fuseau donné. */
export function weekStart(now: Date, tz = WEEK_TIMEZONE): Date {
  const p = zonedParts(now, tz);
  const today = Date.UTC(p.year, p.month - 1, p.day);
  const isoDay = (new Date(today).getUTCDay() + 6) % 7; // lundi = 0
  return zonedMidnight(today - isoDay * DAY_MS, tz);
}

/** Lundi 00:00 suivant (exclu). */
export function weekEnd(now: Date, tz = WEEK_TIMEZONE): Date {
  const start = zonedParts(weekStart(now, tz), tz);
  return zonedMidnight(Date.UTC(start.year, start.month - 1, start.day) + 7 * DAY_MS, tz);
}

export interface WeekTotals {
  base: number;
  bonus: number;
  total: number;
  count: number;
}

export function weekTotals(completions: readonly Pick<Completion, 'basePoints' | 'bonusPoints'>[]): WeekTotals {
  const base = completions.reduce((s, c) => s + c.basePoints, 0);
  const bonus = completions.reduce((s, c) => s + c.bonusPoints, 0);
  return { base, bonus, total: base + bonus, count: completions.length };
}

export interface GoalProgress {
  /** 0 à 100 */
  pct: number;
  reached: boolean;
}

export function goalProgress(total: number, goal: number): GoalProgress {
  const safeGoal = Math.max(1, goal);
  return { pct: Math.min(100, Math.round((total / safeGoal) * 100)), reached: total >= safeGoal };
}
