export type TaskDuration = 2 | 5 | 10;
export type TaskFrequency = 7 | 15 | 30 | 90;

export const DURATIONS: readonly TaskDuration[] = [2, 5, 10];
export const FREQUENCIES: readonly TaskFrequency[] = [7, 15, 30, 90];

/** Pénibilité d'une tâche, en points (colonne `effort_points`). */
export type EffortPoints = 1 | 2 | 3;
export const EFFORT_POINTS: readonly EffortPoints[] = [1, 2, 3];
export const DEFAULT_EFFORT: EffortPoints = 1;

export const ROOMS = [
  'Cuisine',
  'Salle de bain',
  'Salon',
  'Chambre',
  'Entrée',
  'Toute la maison',
] as const;

export interface Task {
  readonly id: string;
  householdCode: string;
  title: string;
  durationMinutes: TaskDuration;
  frequencyDays: TaskFrequency;
  room?: string;
  /** ISO 8601 */
  lastCompletedAt: string | null;
  /** ISO 8601 */
  snoozedUntil: string | null;
  isActive: boolean;
  effortPoints: EffortPoints;
}

/** `effortPoints` absent → `DEFAULT_EFFORT` (tâches du catalogue notamment). */
export type NewTask = Pick<Task, 'title' | 'durationMinutes' | 'frequencyDays' | 'room'> &
  Partial<Pick<Task, 'effortPoints'>>;

/** Validation d'une tâche (table `task_completions`), pour l'objectif de la semaine. */
export interface Completion {
  readonly id: string;
  householdCode: string;
  taskId: string | null;
  taskTitle: string;
  completedBy: string | null;
  basePoints: number;
  bonusPoints: number;
  /** ISO 8601 */
  completedAt: string;
}

export const DEFAULT_WEEKLY_GOAL = 15;

/** 0 = dimanche … 6 = samedi (convention `Date#getDay`). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface TimeSlot {
  id: string;
  days: Weekday[];
  /** "HH:MM" */
  start: string;
  /** "HH:MM" */
  end: string;
}

export type OnboardingStep = 'profile' | 'catalog' | 'done';

export interface DeviceProfile {
  deviceId: string;
  householdCode: string;
  role: 'creator' | 'member';
  displayName: string;
  slots: TimeSlot[];
  timezone: string;
  onboarding: OnboardingStep;
}

export function isTaskDuration(v: number): v is TaskDuration {
  return (DURATIONS as readonly number[]).includes(v);
}

export function isTaskFrequency(v: number): v is TaskFrequency {
  return (FREQUENCIES as readonly number[]).includes(v);
}

export function isEffortPoints(v: unknown): v is EffortPoints {
  return (EFFORT_POINTS as readonly unknown[]).includes(v);
}
