import { TimeSlot, Weekday } from './models';

export const WEEKDAY_SHORT = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'] as const;
export const WEEK: Weekday[] = [1, 2, 3, 4, 5];
export const WEEKEND: Weekday[] = [0, 6];
export const ALL_DAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

export function toMinutes(hhmm: string): number {
  const [h = '0', m = '0'] = hhmm.split(':');
  return Number(h) * 60 + Number(m);
}

function sameDays(a: readonly Weekday[], b: readonly Weekday[]): boolean {
  return a.length === b.length && b.every((d) => a.includes(d));
}

export function describeDays(days: readonly Weekday[]): string {
  if (sameDays(days, ALL_DAYS)) return 'Tous les jours';
  if (sameDays(days, WEEK)) return 'Semaine';
  if (sameDays(days, WEEKEND)) return 'Week-end';
  return ALL_DAYS.filter((d) => days.includes(d))
    .map((d) => WEEKDAY_SHORT[d])
    .join(', ');
}

export function newSlot(days: Weekday[], start: string, end: string): TimeSlot {
  return { id: crypto.randomUUID(), days: [...days], start, end };
}

export function isValidSlot(slot: TimeSlot): boolean {
  return slot.days.length > 0 && toMinutes(slot.end) > toMinutes(slot.start);
}

export function activeSlot(slots: readonly TimeSlot[], now: Date): TimeSlot | undefined {
  const day = now.getDay() as Weekday;
  const minutes = now.getHours() * 60 + now.getMinutes();
  return slots.find(
    (s) => s.days.includes(day) && minutes >= toMinutes(s.start) && minutes < toMinutes(s.end),
  );
}

export interface UpcomingSlot {
  slot: TimeSlot;
  at: Date;
}

export function nextSlot(slots: readonly TimeSlot[], now: Date): UpcomingSlot | null {
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  for (let offset = 0; offset < 8; offset++) {
    const day = new Date(now);
    day.setDate(now.getDate() + offset);
    const weekday = day.getDay() as Weekday;
    const candidates = slots
      .filter((s) => s.days.includes(weekday) && (offset > 0 || toMinutes(s.start) > nowMinutes))
      .sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
    const first = candidates[0];
    if (first) {
      const at = new Date(day);
      const mins = toMinutes(first.start);
      at.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
      return { slot: first, at };
    }
  }
  return null;
}
