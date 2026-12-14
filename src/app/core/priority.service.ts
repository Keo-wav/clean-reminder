import { Injectable } from '@angular/core';
import { Task } from './models';

const DAY_MS = 86_400_000;
/** Score attribué à une tâche jamais réalisée. */
export const NEVER_DONE_SCORE = 1.2;
/** Nombre de meilleures tâches parmi lesquelles on tire au sort. */
export const TOP_POOL_SIZE = 3;

export interface ScoredTask {
  readonly task: Task;
  readonly score: number;
}

export function isSnoozed(task: Task, now: Date): boolean {
  return task.snoozedUntil !== null && new Date(task.snoozedUntil).getTime() > now.getTime();
}

/** Urgence = jours écoulés depuis la dernière fois / fréquence (1 = pile à l'heure). */
export function urgencyScore(task: Task, now: Date): number {
  if (!task.lastCompletedAt) return NEVER_DONE_SCORE;
  const elapsedDays = Math.max(0, now.getTime() - new Date(task.lastCompletedAt).getTime()) / DAY_MS;
  return elapsedDays / task.frequencyDays;
}

/** Tâches actives, non snoozées, triées par urgence décroissante. */
export function rankTasks(tasks: readonly Task[], now: Date): ScoredTask[] {
  return tasks
    .filter((t) => t.isActive && !isSnoozed(t, now))
    .map((task) => ({ task, score: urgencyScore(task, now) }))
    .sort((a, b) => b.score - a.score);
}

/** Tire au sort parmi les 3 tâches les plus urgentes (hors `exclude`). */
export function pickSuggestion(
  tasks: readonly Task[],
  now: Date,
  exclude: ReadonlySet<string> = new Set(),
  random: () => number = Math.random,
): ScoredTask | null {
  const pool = rankTasks(tasks, now)
    .filter((s) => !exclude.has(s.task.id))
    .slice(0, TOP_POOL_SIZE);
  if (pool.length === 0) return null;
  return pool[Math.floor(random() * pool.length)] ?? pool[0]!;
}

@Injectable({ providedIn: 'root' })
export class PriorityService {
  score(task: Task, now = new Date()): number {
    return urgencyScore(task, now);
  }

  rank(tasks: readonly Task[], now = new Date()): ScoredTask[] {
    return rankTasks(tasks, now);
  }

  pick(tasks: readonly Task[], exclude: ReadonlySet<string> = new Set(), now = new Date()): ScoredTask | null {
    return pickSuggestion(tasks, now, exclude);
  }
}
