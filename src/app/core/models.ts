export type TaskDuration = 2 | 5 | 10;
/** Nombre de jours entre deux passages, entier de 1 à 365 (contrainte de la migration 005). */
export type TaskFrequency = number;

export const DURATIONS: readonly TaskDuration[] = [2, 5, 10];
export const MIN_FREQUENCY = 1;
export const MAX_FREQUENCY = 365;
/** Crans du slider de fréquence : au jour près sur deux semaines, puis de plus en plus espacés. */
export const FREQUENCY_STEPS: readonly TaskFrequency[] = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 21, 30, 45, 60, 90, 120, 180, 365,
];

/** Pénibilité d'une tâche, en points (colonne `effort_points`). */
export type EffortPoints = 1 | 2 | 3;
export const EFFORT_POINTS: readonly EffortPoints[] = [1, 2, 3];
export const DEFAULT_EFFORT: EffortPoints = 1;

/**
 * Pièces d'un nouveau foyer (défaut de `households.rooms`, migration 005), stockées par
 * leur clé française et traduites à l'affichage. Chaque foyer peut ensuite les modifier.
 */
export const DEFAULT_ROOMS: readonly string[] = [
  'Cuisine',
  'Salle de bain',
  'Toilettes',
  'Salon',
  'Chambre parentale',
  "Chambre d'enfant",
  'Entrée',
  'Toute la maison',
];

export const MAX_ROOMS = 30;
export const MAX_ROOM_LENGTH = 40;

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

export function isTaskFrequency(v: unknown): v is TaskFrequency {
  return Number.isInteger(v) && (v as number) >= MIN_FREQUENCY && (v as number) <= MAX_FREQUENCY;
}

export function isEffortPoints(v: unknown): v is EffortPoints {
  return (EFFORT_POINTS as readonly unknown[]).includes(v);
}
