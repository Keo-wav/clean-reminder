import { bonusPoints, isBonusEligible, NotificationState, REACTIVITY_WINDOW_MS } from './rewards';

const NOW = new Date('2026-12-20T12:00:00Z');
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000).toISOString();
const notified = (m: number, taskId = 't1'): NotificationState => ({
  lastNotifiedAt: minutesAgo(m),
  lastNotifiedTaskId: taskId,
});
const task = (snoozedUntil: string | null = null) => ({ id: 't1', snoozedUntil });

describe('bonus « Réactivité »', () => {
  it('fenêtre de 30 minutes', () => {
    expect(REACTIVITY_WINDOW_MS).toBe(30 * 60_000);
  });

  it('+1 pt si la tâche notifiée est faite dans les 30 min', () => {
    expect(bonusPoints(task(), notified(0), NOW)).toBe(1);
    expect(bonusPoints(task(), notified(12), NOW)).toBe(1);
    expect(bonusPoints(task(), notified(30), NOW)).toBe(1); // borne incluse
  });

  it('0 au-delà de 30 min', () => {
    expect(bonusPoints(task(), notified(31), NOW)).toBe(0);
    expect(bonusPoints(task(), notified(240), NOW)).toBe(0);
  });

  it('0 si la tâche a été reportée depuis la notification', () => {
    // Snoozée 5 min après la notif (il y a 10 min) → snoozed_until = il y a 5 min + 2 h.
    const snoozedUntil = new Date(NOW.getTime() - 5 * 60_000 + 2 * 3_600_000).toISOString();
    expect(isBonusEligible(task(snoozedUntil), notified(10), NOW)).toBe(false);
  });

  it('un ancien snooze, expiré avant la notification, n’empêche pas le bonus', () => {
    expect(isBonusEligible(task(minutesAgo(60)), notified(10), NOW)).toBe(true);
  });

  it('0 si le téléphone n’a jamais été notifié', () => {
    expect(bonusPoints(task(), null, NOW)).toBe(0);
    expect(bonusPoints(task(), { lastNotifiedAt: null, lastNotifiedTaskId: null }, NOW)).toBe(0);
  });

  it('0 si la notification portait sur une autre tâche, ou a déjà été consommée', () => {
    expect(bonusPoints(task(), notified(5, 'autre'), NOW)).toBe(0);
    expect(bonusPoints(task(), { lastNotifiedAt: minutesAgo(5), lastNotifiedTaskId: null }, NOW)).toBe(0);
  });

  it('0 pour une date de notification dans le futur ou invalide', () => {
    expect(bonusPoints(task(), notified(-5), NOW)).toBe(0);
    expect(bonusPoints(task(), { lastNotifiedAt: 'pas une date', lastNotifiedTaskId: 't1' }, NOW)).toBe(0);
  });
});
