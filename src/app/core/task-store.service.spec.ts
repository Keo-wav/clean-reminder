import { TestBed } from '@angular/core/testing';
import { FakeSupabase, provideTestBackend } from '../../testing/fake-supabase';
import { flushPromises, HOUSEHOLD, makeTask, seedReadyDevice } from '../../testing/fixtures';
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
    });
    expect(JSON.parse(localStorage.getItem('tidypulse.tasks')!)).toHaveLength(1);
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
    });
    expect('room' in store.tasks()[1]!).toBe(false);
  });

  it('passe en état "error" si le serveur échoue', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    fake.respond = () => ({ data: null, error: new Error('offline') });
    const store = await setup(fake.asService());
    expect(store.syncState()).toBe('error');
  });

  it('addTasks insère les lignes en snake_case', async () => {
    const store = await setup(fake.asService());
    await store.addTasks([{ title: 'Aspirer', durationMinutes: 10, frequencyDays: 7 }]);

    const [insert] = fake.callsTo('tasks', 'insert');
    expect(insert!.payload).toEqual([
      expect.objectContaining({ household_code: HOUSEHOLD, title: 'Aspirer', duration_minutes: 10, frequency_days: 7, room: null }),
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

    await store.updateTask('r1', { title: 'Bouilloire', durationMinutes: 5, frequencyDays: 90 });

    const [update] = fake.callsTo('tasks', 'update');
    expect(update!.payload).toEqual({
      title: 'Bouilloire',
      duration_minutes: 5,
      frequency_days: 90,
      room: null,
      last_completed_at: null,
      snoozed_until: null,
      is_active: true,
    });
    expect(fake.callsTo('fn:notification-action')).toHaveLength(0);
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
