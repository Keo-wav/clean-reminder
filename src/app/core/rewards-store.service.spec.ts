import { TestBed } from '@angular/core/testing';
import { FakeSupabase, provideTestBackend } from '../../testing/fake-supabase';
import { flushPromises, HOUSEHOLD, seedReadyDevice } from '../../testing/fixtures';
import { RewardsStore } from './rewards-store.service';
import { SupabaseService } from './supabase.service';
import { weekStart } from './weekly';

let seq = 0;
const completionRow = (overrides: Record<string, unknown> = {}) => ({
  id: `c${++seq}`,
  household_code: HOUSEHOLD,
  task_id: 't1',
  task_title: 'Détartrer la bouilloire',
  completed_by: 'Alex',
  base_points: 2,
  bonus_points: 0,
  completed_at: new Date(Date.now() - 60_000).toISOString(),
  ...overrides,
});

async function setup(supabase?: SupabaseService): Promise<RewardsStore> {
  TestBed.configureTestingModule({ providers: provideTestBackend(supabase) });
  const store = TestBed.inject(RewardsStore);
  TestBed.tick();
  await flushPromises(10);
  return store;
}

describe('RewardsStore', () => {
  let fake: FakeSupabase;
  const respondWith = (household: unknown[] | null, completions: unknown[]) => {
    fake.respond = (call) => {
      if (call.target === 'households' && call.op === 'select') return { data: household, error: null };
      if (call.target === 'task_completions' && call.op === 'select') return { data: completions, error: null };
      return undefined;
    };
  };

  beforeEach(() => {
    fake = new FakeSupabase();
    seedReadyDevice();
  });

  it('charge l’objectif, le cadeau et les validations de la semaine ISO en cours', async () => {
    const recent = completionRow({ base_points: 3, bonus_points: 1, completed_at: new Date(Date.now() - 1000).toISOString() });
    const older = completionRow({ base_points: 2, completed_at: new Date(Date.now() - 5000).toISOString() });
    respondWith([{ weekly_goal_points: 20, current_reward_label: 'Massage des pieds' }], [older, recent]);

    const store = await setup(fake.asService());

    const [select] = fake.callsTo('task_completions', 'select');
    expect(select!.filters).toContainEqual(['eq', 'household_code', HOUSEHOLD]);
    expect(select!.filters).toContainEqual(['gte', 'completed_at', weekStart(new Date()).toISOString()]);
    expect(fake.callsTo('households', 'select')[0]!.filters).toContainEqual(['eq', 'code', HOUSEHOLD]);

    expect(store.goal()).toBe(20);
    expect(store.rewardLabel()).toBe('Massage des pieds');
    expect(store.week().map((c) => c.id)).toEqual([recent.id, older.id]); // plus récente d'abord
    expect(store.week()[0]).toMatchObject({ taskTitle: 'Détartrer la bouilloire', completedBy: 'Alex', basePoints: 3, bonusPoints: 1 });
    expect(store.totals()).toEqual({ base: 5, bonus: 1, total: 6, count: 2 });
    expect(store.progress()).toEqual({ pct: 30, reached: false });
  });

  it('valeurs par défaut : 15 pts, pas de cadeau', async () => {
    respondWith([{ weekly_goal_points: null, current_reward_label: null }], []);
    const store = await setup(fake.asService());
    expect(store.goal()).toBe(15);
    expect(store.rewardLabel()).toBeNull();
    expect(store.progress().reached).toBe(false);
  });

  it('ignore une validation de la semaine précédente', async () => {
    const lastWeek = completionRow({ completed_at: new Date(weekStart(new Date()).getTime() - 3_600_000).toISOString() });
    respondWith([], [lastWeek]);
    const store = await setup(fake.asService());
    expect(store.week()).toEqual([]);
  });

  it('objectif atteint', async () => {
    respondWith([{ weekly_goal_points: 4, current_reward_label: null }], [completionRow({ base_points: 3, bonus_points: 1 })]);
    const store = await setup(fake.asService());
    expect(store.progress()).toEqual({ pct: 100, reached: true });
  });

  it('Realtime : ajoute les validations de l’autre téléphone (sans doublon) et retire les suppressions', async () => {
    respondWith([], []);
    const store = await setup(fake.asService());
    const row = completionRow({ id: 'c-autre' });

    fake.emit('INSERT', { new: row }, 'task_completions');
    fake.emit('INSERT', { new: row }, 'task_completions');
    expect(store.week().map((c) => c.id)).toEqual(['c-autre']);

    fake.emit('DELETE', { old: { id: 'c-autre' } }, 'task_completions');
    expect(store.week()).toEqual([]);
  });

  it('add rend visible tout de suite une validation locale, et ignore son écho Realtime', async () => {
    respondWith([], []);
    const store = await setup(fake.asService());
    const completion = {
      id: 'c-local',
      householdCode: HOUSEHOLD,
      taskId: 't1',
      taskTitle: 'Aspirer',
      completedBy: 'Alex',
      basePoints: 2,
      bonusPoints: 1,
      completedAt: new Date().toISOString(),
    };

    store.add(completion);
    fake.emit('INSERT', { new: completionRow({ id: 'c-local' }) }, 'task_completions');

    expect(store.week()).toEqual([completion]);
    expect(store.totals().total).toBe(3);
  });

  it('removeCompletion retire la ligne et la supprime côté serveur', async () => {
    const row = completionRow({ id: 'c-erreur' });
    respondWith([], [row]);
    const store = await setup(fake.asService());

    await store.removeCompletion('c-erreur');

    expect(store.week()).toEqual([]);
    expect(fake.callsTo('task_completions', 'delete')[0]!.filters).toEqual([['eq', 'id', 'c-erreur']]);
  });

  it('saveGoal n’envoie que les 2 colonnes autorisées (cadeau vide → null)', async () => {
    respondWith([], []);
    const store = await setup(fake.asService());

    await store.saveGoal(25, '  Commande burgers ');
    expect(fake.callsTo('households', 'update')[0]).toMatchObject({
      payload: { weekly_goal_points: 25, current_reward_label: 'Commande burgers' },
      filters: [['eq', 'code', HOUSEHOLD]],
    });
    expect(store.goal()).toBe(25);
    expect(store.rewardLabel()).toBe('Commande burgers');

    await store.saveGoal(10, '   ');
    expect(fake.callsTo('households', 'update')[1]!.payload).toEqual({ weekly_goal_points: 10, current_reward_label: null });
  });

  it('saveGoal refuse un objectif qui n’est pas un entier ≥ 1', async () => {
    respondWith([], []);
    const store = await setup(fake.asService());
    await expect(store.saveGoal(0, '')).rejects.toThrow();
    await expect(store.saveGoal(2.5, '')).rejects.toThrow();
    expect(fake.callsTo('households', 'update')).toHaveLength(0);
  });

  it('mode local : rien n’est chargé', async () => {
    const store = await setup();
    expect(store.enabled).toBe(false);
    expect(store.goal()).toBe(15);
    expect(store.week()).toEqual([]);
  });
});
