import { TestBed } from '@angular/core/testing';
import { daysAgo, makeTask } from '../../testing/fixtures';
import { isSnoozed, NEVER_DONE_SCORE, pickSuggestion, PriorityService, rankTasks, urgencyScore } from './priority.service';

const NOW = new Date('2026-12-15T12:00:00Z');

describe('urgencyScore', () => {
  it('vaut 1.2 pour une tâche jamais faite', () => {
    expect(urgencyScore(makeTask({ lastCompletedAt: null }), NOW)).toBe(NEVER_DONE_SCORE);
    expect(NEVER_DONE_SCORE).toBe(1.2);
  });

  it.each([
    [15, 30, 0.5],
    [30, 30, 1],
    [14, 7, 2],
    [0, 7, 0],
  ])('%i jours écoulés / fréquence %i = %d', (elapsed, frequency, expected) => {
    const task = makeTask({ lastCompletedAt: daysAgo(elapsed, NOW), frequencyDays: frequency as 7 | 30 });
    expect(urgencyScore(task, NOW)).toBeCloseTo(expected, 5);
  });

  it('ne devient jamais négatif si la date est dans le futur (horloge décalée)', () => {
    const task = makeTask({ lastCompletedAt: new Date(NOW.getTime() + 3_600_000).toISOString() });
    expect(urgencyScore(task, NOW)).toBe(0);
  });
});

describe('isSnoozed', () => {
  it('est vrai uniquement si snoozedUntil est dans le futur', () => {
    expect(isSnoozed(makeTask({ snoozedUntil: null }), NOW)).toBe(false);
    expect(isSnoozed(makeTask({ snoozedUntil: '2026-12-15T13:00:00Z' }), NOW)).toBe(true);
    expect(isSnoozed(makeTask({ snoozedUntil: '2026-12-15T11:00:00Z' }), NOW)).toBe(false);
  });
});

describe('rankTasks', () => {
  it('exclut les tâches inactives et snoozées, puis trie par urgence décroissante', () => {
    const fresh = makeTask({ title: 'fresh', lastCompletedAt: daysAgo(1, NOW) });
    const late = makeTask({ title: 'late', lastCompletedAt: daysAgo(60, NOW) });
    const never = makeTask({ title: 'never' });
    const inactive = makeTask({ title: 'inactive', isActive: false });
    const snoozed = makeTask({ title: 'snoozed', snoozedUntil: '2026-12-15T14:00:00Z' });

    const ranked = rankTasks([fresh, inactive, late, snoozed, never], NOW);

    expect(ranked.map((r) => r.task.title)).toEqual(['late', 'never', 'fresh']);
  });
});

describe('pickSuggestion', () => {
  const tasks = [
    makeTask({ title: 'A', lastCompletedAt: daysAgo(90, NOW) }), // 3
    makeTask({ title: 'B', lastCompletedAt: daysAgo(60, NOW) }), // 2
    makeTask({ title: 'C' }), // 1.2
    makeTask({ title: 'D', lastCompletedAt: daysAgo(3, NOW) }), // 0.1
  ];

  it('tire uniquement parmi les 3 tâches les plus urgentes', () => {
    const picked = [0, 0.4, 0.99].map((r) => pickSuggestion(tasks, NOW, new Set(), () => r)?.task.title);
    expect(picked).toEqual(['A', 'B', 'C']);
  });

  it('atteint chaque tâche du top 3 avec Math.random', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) seen.add(pickSuggestion(tasks, NOW)!.task.title);
    expect([...seen].sort()).toEqual(['A', 'B', 'C']);
  });

  it('respecte la liste d’exclusion (reroll) et remonte la suivante dans le top 3', () => {
    const exclude = new Set([tasks[0]!.id]);
    const picked = [0, 0.5, 0.99].map((r) => pickSuggestion(tasks, NOW, exclude, () => r)?.task.title);
    expect(picked).toEqual(['B', 'C', 'D']);
  });

  it('renvoie null quand rien n’est éligible', () => {
    expect(pickSuggestion([], NOW)).toBeNull();
    expect(pickSuggestion([makeTask({ isActive: false })], NOW)).toBeNull();
  });
});

describe('PriorityService', () => {
  it('délègue aux fonctions pures', () => {
    const service = TestBed.inject(PriorityService);
    const task = makeTask();
    expect(service.score(task)).toBe(NEVER_DONE_SCORE);
    expect(service.rank([task])).toHaveLength(1);
    expect(service.pick([task])?.task).toBe(task);
    expect(service.pick([task], new Set([task.id]))).toBeNull();
  });
});
