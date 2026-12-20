// Règle du bonus « Réactivité ».
// ⚠ Dupliquée dans supabase/functions/_shared/rewards.ts : modifier les deux ensemble.

/** Délai après la notification pendant lequel la tâche notifiée rapporte +1 pt. */
export const REACTIVITY_WINDOW_MS = 30 * 60 * 1000;
export const REACTIVITY_BONUS = 1;

/** Dernière notification reçue par l'appareil (colonnes de `devices`). */
export interface NotificationState {
  /** ISO 8601 */
  lastNotifiedAt: string | null;
  lastNotifiedTaskId: string | null;
}

export interface BonusTask {
  id: string;
  /** ISO 8601 */
  snoozedUntil: string | null;
}

/**
 * La tâche donne droit au bonus si c'est celle notifiée à cet appareil, il y a 30 min
 * au plus, et qu'elle n'a pas été reportée depuis. Une tâche ne pouvant pas être notifiée
 * pendant un snooze, `snoozedUntil > lastNotifiedAt` signifie « reportée après la notif ».
 */
export function isBonusEligible(task: BonusTask, state: NotificationState | null, now: Date): boolean {
  if (!state?.lastNotifiedAt || state.lastNotifiedTaskId !== task.id) return false;
  const notifiedAt = new Date(state.lastNotifiedAt).getTime();
  const elapsed = now.getTime() - notifiedAt;
  if (Number.isNaN(elapsed) || elapsed < 0 || elapsed > REACTIVITY_WINDOW_MS) return false;
  return !(task.snoozedUntil && new Date(task.snoozedUntil).getTime() > notifiedAt);
}

export function bonusPoints(task: BonusTask, state: NotificationState | null, now: Date): number {
  return isBonusEligible(task, state, now) ? REACTIVITY_BONUS : 0;
}
