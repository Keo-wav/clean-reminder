import { TestBed } from '@angular/core/testing';
import { FakeSupabase, provideTestBackend } from '../../testing/fake-supabase';
import { flushPromises, HOUSEHOLD, makeTask, seedReadyDevice } from '../../testing/fixtures';
import { RewardsStore } from './rewards-store.service';
import { SupabaseService } from './supabase.service';
import { TaskStore } from './task-store.service';

const row = (overrides: Record<string, unknown> = {}) => ({
  id: 'r1',
  household_code: HOUSEHOLD,
  title: 'Détartrer la bouilloire',
  duration_minutes: 2,
  frequency_days: 30,
  room: 'Cuisine',
  last_completed_at: null,
  snoozed_until: null,
  is_active: true,
  effort_points: 2,
  ...overrides,
});

async function setup(supabase?: SupabaseService): Promise<TaskStore> {
  TestBed.configureTestingModule({ providers: provideTestBackend(supabase) });
  const store = TestBed.inject(TaskStore);
  TestBed.tick(); // déclenche connect(code)
  await flushPromises(10);
  return store;
}

describe('TaskStore (mode local)', () => {
  it('recharge les tâches depuis le cache localStorage', async () => {
    const task = makeTask({ title: 'En cache' });
    seedReadyDevice({ tasks: [task] });
    const store = await setup();
    expect(store.tasks()).toEqual([task]);
    expect(store.syncState()).toBe('local');
  });

  it('donne 1 pt aux tâches d’un cache antérieur à la pénibilité', async () => {
    const { effortPoints: _e, ...legacy } = makeTask({ title: 'Ancien cache' });
    seedReadyDevice();
    localStorage.setItem('tidypulse.tasks', JSON.stringify([legacy]));
    const store = await setup();
    expect(store.tasks()[0]).toMatchObject({ title: 'Ancien cache', effortPoints: 1 });
  });

  it('addTasks crée des tâches actives jamais faites, rattachées au foyer', async () => {
    seedReadyDevice();
    const store = await setup();

    await store.addTasks([{ title: '  Aspirer  ', durationMinutes: 10, frequencyDays: 7, room: 'Salon' }]);

    expect(store.tasks()).toHaveLength(1);
    expect(store.tasks()[0]).toMatchObject({
      householdCode: HOUSEHOLD,
      title: 'Aspirer',
      durationMinutes: 10,
      frequencyDays: 7,
      room: 'Salon',
      isActive: true,
      lastCompletedAt: null,
      snoozedUntil: null,
      effortPoints: 1,
    });
    expect(JSON.parse(localStorage.getItem('tidypulse.tasks')!)).toHaveLength(1);
  });

  it('addTasks garde la pénibilité fournie', async () => {
    seedReadyDevice();
    const store = await setup();
    await store.addTasks([{ title: 'Four', durationMinutes: 10, frequencyDays: 30, effortPoints: 3 }]);
    expect(store.tasks()[0]!.effortPoints).toBe(3);
  });

  it('markDone horodate et annule le snooze', async () => {
    const task = makeTask({ snoozedUntil: '2099-01-01T00:00:00Z' });
    seedReadyDevice({ tasks: [task] });
    const store = await setup();

    const before = Date.now();
    await store.markDone(task.id);

    const updated = store.tasks()[0]!;
    expect(new Date(updated.lastCompletedAt!).getTime()).toBeGreaterThanOrEqual(before);
    expect(updated.snoozedUntil).toBeNull();
  });

  it('markDone renvoie les points (pénibilité, sans bonus hors ligne)', async () => {
    const task = makeTask({ effortPoints: 2 });
    seedReadyDevice({ tasks: [task] });
    const store = await setup();
    expect(await store.markDone(task.id)).toEqual({ base: 2, bonus: 0 });
    expect(await store.markDone('inconnue')).toBeNull();
  });

  it('snooze reporte de 2 h', async () => {
    const task = makeTask();
    seedReadyDevice({ tasks: [task] });
    const store = await setup();

    await store.snooze(task.id);

    const until = new Date(store.tasks()[0]!.snoozedUntil!).getTime();
    expect(until - Date.now()).toBeGreaterThan(2 * 3_600_000 - 5_000);
    expect(until - Date.now()).toBeLessThanOrEqual(2 * 3_600_000);
  });

  it('updateTask modifie titre / durée / fréquence / pièce et retire une pièce vidée', async () => {
    const task = makeTask({ room: 'Cuisine' });
    seedReadyDevice({ tasks: [task] });
    const store = await setup();

    await store.updateTask(task.id, { title: ' Nouveau titre ', durationMinutes: 2, frequencyDays: 90, room: '' });

    const updated = store.tasks()[0]!;
    expect(updated).toMatchObject({ title: 'Nouveau titre', durationMinutes: 2, frequencyDays: 90 });
    expect('room' in updated).toBe(false);
  });

  it('updateTask change la pénibilité si fournie, la garde sinon', async () => {
    const task = makeTask({ effortPoints: 2 });
    seedReadyDevice({ tasks: [task] });
    const store = await setup();

    await store.updateTask(task.id, { title: 'A', durationMinutes: 5, frequencyDays: 30 });
    expect(store.tasks()[0]!.effortPoints).toBe(2);

    await store.updateTask(task.id, { title: 'A', durationMinutes: 5, frequencyDays: 30, effortPoints: 3 });
    expect(store.tasks()[0]!.effortPoints).toBe(3);
  });

  it('updateTask ignore un titre vide', async () => {
    const task = makeTask({ title: 'Garde-moi' });
    seedReadyDevice({ tasks: [task] });
    const store = await setup();

    await store.updateTask(task.id, { title: '   ', durationMinutes: 2, frequencyDays: 7 });

    expect(store.tasks()[0]!.title).toBe('Garde-moi');
  });

  it('setActive et remove', async () => {
    const [a, b] = [makeTask(), makeTask()];
    seedReadyDevice({ tasks: [a, b] });
    const store = await setup();

    await store.setActive(a.id, false);
    expect(store.activeTasks().map((t) => t.id)).toEqual([b.id]);

    await store.remove(b.id);
    expect(store.tasks().map((t) => t.id)).toEqual([a.id]);
  });
});

describe('TaskStore (Supabase)', () => {
  let fake: FakeSupabase;

  beforeEach(() => {
    fake = new FakeSupabase();
    seedReadyDevice();
  });

  it('charge les tâches du foyer et convertit snake_case → camelCase', async () => {
    fake.respond = (call) =>
      call.target === 'tasks' && call.op === 'select' ? { data: [row(), row({ id: 'r2', room: null })], error: null } : undefined;

    const store = await setup(fake.asService());

    expect(fake.callsTo('tasks', 'select')[0]!.filters).toContainEqual(['eq', 'household_code', HOUSEHOLD]);
    expect(store.syncState()).toBe('synced');
    expect(store.tasks()[0]).toEqual({
      id: 'r1',
      householdCode: HOUSEHOLD,
      title: 'Détartrer la bouilloire',
      durationMinutes: 2,
      frequencyDays: 30,
      room: 'Cuisine',
      lastCompletedAt: null,
      snoozedUntil: null,
      isActive: true,
      effortPoints: 2,
    });
    expect('room' in store.tasks()[1]!).toBe(false);
  });

  it('vaut 1 pt si effort_points est absent ou invalide', async () => {
    const { effort_points: _e, ...legacy } = row();
    fake.respond = (call) =>
      call.target === 'tasks' && call.op === 'select'
        ? { data: [legacy, row({ id: 'r2', effort_points: 7 })], error: null }
        : undefined;
    const store = await setup(fake.asService());
    expect(store.tasks().map((t) => t.effortPoints)).toEqual([1, 1]);
  });

  it('passe en état "error" si le serveur échoue', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    fake.respond = () => ({ data: null, error: new Error('offline') });
    const store = await setup(fake.asService());
    expect(store.syncState()).toBe('error');
  });

  it('addTasks insère les lignes en snake_case', async () => {
    const store = await setup(fake.asService());
    await store.addTasks([
      { title: 'Aspirer', durationMinutes: 10, frequencyDays: 7 },
      { title: 'Four', durationMinutes: 10, frequencyDays: 30, effortPoints: 3 },
    ]);

    const [insert] = fake.callsTo('tasks', 'insert');
    expect(insert!.payload).toEqual([
      expect.objectContaining({
        household_code: HOUSEHOLD,
        title: 'Aspirer',
        duration_minutes: 10,
        frequency_days: 7,
        room: null,
        effort_points: 1,
      }),
      expect.objectContaining({ title: 'Four', effort_points: 3 }),
    ]);
  });

  it('markDone écrit la tâche puis prévient notification-action (alreadyApplied)', async () => {
    fake.respond = (call) => (call.target === 'tasks' && call.op === 'select' ? { data: [row()], error: null } : undefined);
    const store = await setup(fake.asService());

    await store.markDone('r1');
    await flushPromises();

    const [update] = fake.callsTo('tasks', 'update');
    expect(update!.filters).toContainEqual(['eq', 'id', 'r1']);
    expect(update!.payload).toMatchObject({ last_completed_at: expect.any(String), snoozed_until: null });
    expect(fake.callsTo('fn:notification-action')[0]!.payload).toEqual({
      action: 'done',
      taskId: 'r1',
      deviceId: 'device-1',
      alreadyApplied: true,
    });
  });

  it('snooze envoie action "snooze" à notification-action', async () => {
    fake.respond = (call) => (call.target === 'tasks' && call.op === 'select' ? { data: [row()], error: null } : undefined);
    const store = await setup(fake.asService());

    await store.snooze('r1');
    await flushPromises();

    expect(fake.callsTo('fn:notification-action')[0]!.payload).toMatchObject({ action: 'snooze' });
  });

  it('updateTask envoie toutes les colonnes éditables (sans id ni household_code)', async () => {
    fake.respond = (call) => (call.target === 'tasks' && call.op === 'select' ? { data: [row()], error: null } : undefined);
    const store = await setup(fake.asService());

    await store.updateTask('r1', { title: 'Bouilloire', durationMinutes: 5, frequencyDays: 90, effortPoints: 3 });

    const [update] = fake.callsTo('tasks', 'update');
    expect(update!.payload).toEqual({
      title: 'Bouilloire',
      duration_minutes: 5,
      frequency_days: 90,
      room: null,
      last_completed_at: null,
      snoozed_until: null,
      is_active: true,
      effort_points: 3,
    });
    expect(fake.callsTo('fn:notification-action')).toHaveLength(0);
  });

  describe('validations et bonus « Réactivité »', () => {
    const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
    const withDevice = (device: Record<string, unknown> | null, tasks = [row({ effort_points: 3 })]) => {
      fake.respond = (call) => {
        if (call.target === 'tasks' && call.op === 'select') return { data: tasks, error: null };
        if (call.target === 'devices' && call.op === 'select') return { data: device ? [device] : [], error: null };
        return undefined;
      };
    };

    it('lit la dernière notification de CE téléphone', async () => {
      withDevice({ last_notified_at: minutesAgo(5), last_notified_task_id: 'r1' });
      const store = await setup(fake.asService());
      const [select] = fake.callsTo('devices', 'select');
      expect(select!.filters).toContainEqual(['eq', 'id', 'device-1']);
      expect(store.notification()).toEqual({ lastNotifiedAt: expect.any(String), lastNotifiedTaskId: 'r1' });
    });

    it('markDone enregistre la validation avec +1 pt dans les 30 min, puis consomme la notification', async () => {
      withDevice({ last_notified_at: minutesAgo(10), last_notified_task_id: 'r1' });
      const store = await setup(fake.asService());

      expect(await store.markDone('r1')).toEqual({ base: 3, bonus: 1 });

      const [insert] = fake.callsTo('task_completions', 'insert');
      expect(insert!.payload).toEqual({
        id: expect.any(String),
        household_code: HOUSEHOLD,
        task_id: 'r1',
        task_title: 'Détartrer la bouilloire',
        completed_by: 'Alex',
        base_points: 3,
        bonus_points: 1,
        completed_at: expect.any(String),
      });
      // Une même notification ne donne le bonus qu'une fois.
      expect(store.notification()!.lastNotifiedTaskId).toBeNull();
      expect(store.completionPoints(store.tasks()[0]!).bonus).toBe(0);
    });

    it('markDone alimente tout de suite la jauge, avec le même id que la ligne insérée', async () => {
      withDevice({ last_notified_at: minutesAgo(10), last_notified_task_id: 'r1' });
      const store = await setup(fake.asService());
      const rewards = TestBed.inject(RewardsStore);

      await store.markDone('r1');

      const [insert] = fake.callsTo('task_completions', 'insert');
      expect(rewards.week()).toEqual([
        expect.objectContaining({ id: (insert!.payload as { id: string }).id, basePoints: 3, bonusPoints: 1 }),
      ]);
      expect(rewards.totals().total).toBe(4);
    });

    it('pas de bonus au-delà de 30 min', async () => {
      withDevice({ last_notified_at: minutesAgo(45), last_notified_task_id: 'r1' });
      const store = await setup(fake.asService());
      expect(await store.markDone('r1')).toEqual({ base: 3, bonus: 0 });
      expect(fake.callsTo('task_completions', 'insert')[0]!.payload).toMatchObject({ bonus_points: 0 });
    });

    it('pas de bonus si la tâche a été reportée depuis la notification', async () => {
      const snoozedUntil = new Date(Date.now() - 2 * 60_000 + 2 * 3_600_000).toISOString();
      withDevice({ last_notified_at: minutesAgo(10), last_notified_task_id: 'r1' }, [
        row({ effort_points: 2, snoozed_until: snoozedUntil }),
      ]);
      const store = await setup(fake.asService());
      expect(await store.markDone('r1')).toEqual({ base: 2, bonus: 0 });
    });

    it('pas de bonus si le téléphone n’a jamais été notifié', async () => {
      withDevice({ last_notified_at: null, last_notified_task_id: null });
      const store = await setup(fake.asService());
      expect(await store.markDone('r1')).toEqual({ base: 3, bonus: 0 });
    });

    it('« Plus tard » consomme la notification : plus de bonus ensuite', async () => {
      withDevice({ last_notified_at: minutesAgo(5), last_notified_task_id: 'r1' });
      const store = await setup(fake.asService());
      expect(store.completionPoints(store.tasks()[0]!).bonus).toBe(1);

      await store.snooze('r1');

      expect(store.completionPoints(store.tasks()[0]!).bonus).toBe(0);
    });

    it('un échec de lecture de la notification ne casse pas la synchro', async () => {
      jest.spyOn(console, 'warn').mockImplementation(() => undefined);
      fake.respond = (call) => {
        if (call.target === 'tasks') return { data: [row()], error: null };
        if (call.target === 'devices') return { data: null, error: new Error('column does not exist') };
        return undefined;
      };
      const store = await setup(fake.asService());
      expect(store.syncState()).toBe('synced');
      expect(store.notification()).toBeNull();
      expect(await store.markDone('r1')).toEqual({ base: 2, bonus: 0 });
    });
  });

  it('remove supprime la ligne côté serveur', async () => {
    fake.respond = (call) => (call.target === 'tasks' && call.op === 'select' ? { data: [row()], error: null } : undefined);
    const store = await setup(fake.asService());

    await store.remove('r1');

    expect(fake.callsTo('tasks', 'delete')[0]!.filters).toEqual([['eq', 'id', 'r1']]);
    expect(store.tasks()).toEqual([]);
  });

  it('applique les événements Realtime de l’autre téléphone', async () => {
    fake.respond = (call) => (call.target === 'tasks' && call.op === 'select' ? { data: [row()], error: null } : undefined);
    const store = await setup(fake.asService());

    fake.emit('INSERT', { new: row({ id: 'r2', title: 'Nouvelle' }) });
    expect(store.tasks().map((t) => t.id)).toEqual(['r1', 'r2']);

    fake.emit('UPDATE', { new: row({ id: 'r1', last_completed_at: '2026-12-15T10:00:00Z' }) });
    expect(store.tasks()[0]!.lastCompletedAt).toBe('2026-12-15T10:00:00Z');

    fake.emit('DELETE', { old: { id: 'r2' } });
    expect(store.tasks().map((t) => t.id)).toEqual(['r1']);
  });
});
