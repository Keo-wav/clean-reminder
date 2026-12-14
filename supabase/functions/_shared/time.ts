export interface TimeSlot {
  id: string;
  days: number[]; // 0 = dimanche
  start: string; // HH:MM
  end: string; // HH:MM
}

const WEEKDAYS: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** Heure locale de l'appareil (fuseau IANA). */
export function localNow(timeZone: string, now = new Date()) {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);
  } catch {
    return localNow('Europe/Paris', now);
  }
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return {
    weekday: WEEKDAYS[get('weekday')] ?? 0,
    minutes: Number(get('hour')) * 60 + Number(get('minute')),
    date: `${get('year')}-${get('month')}-${get('day')}`,
  };
}

export function currentSlot(slots: TimeSlot[], local: ReturnType<typeof localNow>): TimeSlot | undefined {
  return slots.find(
    (s) => s.days.includes(local.weekday) && local.minutes >= toMinutes(s.start) && local.minutes < toMinutes(s.end),
  );
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Valide le JSON `devices.quiet_slots` (on ignore silencieusement les entrées invalides). */
export function parseSlots(raw: unknown): TimeSlot[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (s): s is TimeSlot =>
      typeof s === 'object' && s !== null &&
      Array.isArray(s.days) && s.days.every((d: unknown) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6) &&
      typeof s.start === 'string' && HHMM.test(s.start) &&
      typeof s.end === 'string' && HHMM.test(s.end),
  );
}
