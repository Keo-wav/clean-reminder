// Règle du bonus « Réactivité ».
// ⚠ Copie de src/app/core/rewards.ts (Deno n'importe pas depuis src/) : modifier les deux ensemble.

/** Délai après la notification pendant lequel la tâche notifiée rapporte +1 pt. */
export const REACTIVITY_WINDOW_MS = 30 * 60 * 1000;
export const REACTIVITY_BONUS = 1;

/** Dernière notification reçue par l'appareil (colonnes de `devices`). */
export interface NotificationState {
  last_notified_at: string | null;
  last_notified_task_id: string | null;
}

export interface BonusTask {
  id: string;
  snoozed_until: string | null;
}

/**
 * La tâche donne droit au bonus si c'est celle notifiée à cet appareil, il y a 30 min
 * au plus, et qu'elle n'a pas été reportée depuis. Une tâche ne pouvant pas être notifiée
 * pendant un snooze, `snoozed_until > last_notified_at` signifie « reportée après la notif ».
 */
export function isBonusEligible(task: BonusTask, state: NotificationState | null, now: Date): boolean {
  if (!state?.last_notified_at || state.last_notified_task_id !== task.id) return false;
  const notifiedAt = new Date(state.last_notified_at).getTime();
  const elapsed = now.getTime() - notifiedAt;
  if (Number.isNaN(elapsed) || elapsed < 0 || elapsed > REACTIVITY_WINDOW_MS) return false;
  return !(task.snoozed_until && new Date(task.snoozed_until).getTime() > notifiedAt);
}

export function bonusPoints(task: BonusTask, state: NotificationState | null, now: Date): number {
  return isBonusEligible(task, state, now) ? REACTIVITY_BONUS : 0;
}

/** Points de base = pénibilité (1 à 3), 1 si absente ou invalide. */
export function basePoints(effortPoints: unknown): number {
  return effortPoints === 1 || effortPoints === 2 || effortPoints === 3 ? effortPoints : 1;
}
