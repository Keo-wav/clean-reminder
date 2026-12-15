import { TimeSlot, Weekday } from './models';

export const WEEK: Weekday[] = [1, 2, 3, 4, 5];
export const WEEKEND: Weekday[] = [0, 6];
export const ALL_DAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

export type DayPreset = 'week' | 'weekend' | 'everyday';
export const DAY_PRESETS: readonly { key: DayPreset; days: Weekday[] }[] = [
  { key: 'week', days: WEEK },
  { key: 'weekend', days: WEEKEND },
  { key: 'everyday', days: ALL_DAYS },
];

/** Format de stockage strict (identique à la validation de send-scheduled-pushes). */
export const HHMM_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const pad = (n: number) => String(n).padStart(2, '0');

/** "9:5", "09:05:00", "9:05" → "09:05". Renvoie null si l'heure n'est pas valide. */
export function normalizeHHmm(value: string): string | null {
  const m = /^(\d{1,2}):(\d{1,2})(?::\d{2})?$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${pad(h)}:${pad(min)}`;
}

/** Heure 24 h "HH:mm" d'une date locale (jamais d'AM/PM, quelle que soit la locale). */
export function formatHHmm(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatRange(slot: Pick<TimeSlot, 'start' | 'end'>): string {
  return `${slot.start} - ${slot.end}`;
}

export function toMinutes(hhmm: string): number {
  const [h = '0', m = '0'] = hhmm.split(':');
  return Number(h) * 60 + Number(m);
}

function sameDays(a: readonly Weekday[], b: readonly Weekday[]): boolean {
  return a.length === b.length && b.every((d) => a.includes(d));
}

export function dayPreset(days: readonly Weekday[]): DayPreset | null {
  return DAY_PRESETS.find((p) => sameDays(days, p.days))?.key ?? null;
}

export function newSlot(days: Weekday[], start: string, end: string): TimeSlot {
  return { id: crypto.randomUUID(), days: [...days], start, end };
}

export function isValidSlot(slot: TimeSlot): boolean {
  return (
    slot.days.length > 0 &&
    HHMM_PATTERN.test(slot.start) &&
    HHMM_PATTERN.test(slot.end) &&
    toMinutes(slot.end) > toMinutes(slot.start)
  );
}

/** Garantit des créneaux "HH:mm" stricts avant enregistrement (quiet_slots). */
export function normalizeSlots(slots: readonly TimeSlot[]): TimeSlot[] {
  return slots.map((s) => ({
    id: s.id,
    days: [...new Set(s.days)].sort() as Weekday[],
    start: normalizeHHmm(s.start) ?? '00:00',
    end: normalizeHHmm(s.end) ?? '00:00',
  }));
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
    const first = slots
      .filter((s) => s.days.includes(weekday) && (offset > 0 || toMinutes(s.start) > nowMinutes))
      .sort((a, b) => toMinutes(a.start) - toMinutes(b.start))[0];
    if (first) {
      const at = new Date(day);
      const mins = toMinutes(first.start);
      at.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
      return { slot: first, at };
    }
  }
  return null;
}
