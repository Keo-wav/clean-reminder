import { DeviceProfile, Task, TimeSlot } from '../app/core/models';

export const HOUSEHOLD = 'APPART-482';
const DAY_MS = 86_400_000;

let seq = 0;
export function makeTask(overrides: Partial<Task> = {}): Task {
  seq++;
  return {
    id: `task-${seq}`,
    householdCode: HOUSEHOLD,
    title: `Tâche ${seq}`,
    durationMinutes: 5,
    frequencyDays: 30,
    lastCompletedAt: null,
    snoozedUntil: null,
    isActive: true,
    effortPoints: 1,
    ...overrides,
  };
}

/** ISO d'il y a `days` jours par rapport à `now`. */
export function daysAgo(days: number, now = new Date()): string {
  return new Date(now.getTime() - days * DAY_MS).toISOString();
}

export function makeSlot(overrides: Partial<TimeSlot> = {}): TimeSlot {
  return { id: 'slot-1', days: [1, 2, 3, 4, 5], start: '12:30', end: '13:30', ...overrides };
}

/** Pré-remplit le localStorage comme un appareil ayant terminé l'onboarding. */
export function seedReadyDevice(options: { tasks?: Task[]; profile?: Partial<DeviceProfile>; lang?: 'fr' | 'en' } = {}): void {
  const profile: DeviceProfile = {
    deviceId: 'device-1',
    householdCode: HOUSEHOLD,
    role: 'creator',
    displayName: 'Alex',
    slots: [makeSlot()],
    timezone: 'Europe/Paris',
    onboarding: 'done',
    ...options.profile,
  };
  localStorage.setItem('tidypulse.deviceId', profile.deviceId);
  localStorage.setItem('tidypulse.householdCode', profile.householdCode);
  localStorage.setItem('tidypulse.profile', JSON.stringify(profile));
  localStorage.setItem('tidypulse.tasks', JSON.stringify(options.tasks ?? []));
  localStorage.setItem('tidypulse.lang', options.lang ?? 'fr');
}

/** Laisse passer les promesses en attente (écritures Supabase optimistes, etc.). */
export async function flushPromises(times = 5): Promise<void> {
  for (let i = 0; i < times; i++) await Promise.resolve();
}
