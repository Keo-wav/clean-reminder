import { bootApp } from '../../testing/app-harness';
import { button, click, text } from '../../testing/dom';
import { FakeSupabase } from '../../testing/fake-supabase';
import { flushPromises, HOUSEHOLD, seedReadyDevice } from '../../testing/fixtures';

const row = (id: string, title: string, extra: Record<string, unknown> = {}) => ({
  id,
  household_code: HOUSEHOLD,
  title,
  duration_minutes: 5,
  frequency_days: 30,
  room: null,
  last_completed_at: null,
  snoozed_until: null,
  is_active: true,
  ...extra,
});

describe('Intégration · synchronisation foyer (Supabase)', () => {
  let fake: FakeSupabase;

  beforeEach(() => {
    jest.spyOn(Math, 'random').mockReturnValue(0);
    seedReadyDevice();
    fake = new FakeSupabase();
    fake.respond = (call) =>
      call.target === 'tasks' && call.op === 'select'
        ? { data: [row('t1', 'Bonde de douche', { last_completed_at: '2026-01-01T00:00:00Z' }), row('t2', 'Joint du frigo')], error: null }
        : undefined;
  });

  it('charge les tâches du foyer depuis le serveur au démarrage', async () => {
    const app = await bootApp('/todo', fake.asService());
    await app.until(() => text(app.el).includes('Bonde de douche'), 'tâches serveur');
    expect(fake.callsTo('tasks', 'select')[0]!.filters).toContainEqual(['eq', 'household_code', HOUSEHOLD]);
  });

  it('quand l’autre téléphone valide la tâche affichée, une autre est proposée', async () => {
    const app = await bootApp('/todo', fake.asService());
    await app.until(() => text(app.el.querySelector('article h2') ?? app.el).includes('Bonde de douche'), 'suggestion');

    fake.emit('UPDATE', { new: row('t1', 'Bonde de douche', { last_completed_at: new Date().toISOString() }) });
    await app.stable();

    // t1 vient d'être faite (score ≈ 0) : t2 (jamais faite, 1.2) passe devant au prochain tirage
    expect(text(app.el.querySelector('article h2')!)).toBe('Bonde de douche'); // la suggestion affichée reste stable…
    await click(app.harness.fixture, button(app.el, 'Autre tâche'));
    expect(text(app.el.querySelector('article h2')!)).toBe('Joint du frigo'); // …et le tirage tient compte du serveur
  });

  it('« C’est fait ! » écrit la tâche et prévient l’autre téléphone via notification-action', async () => {
    const app = await bootApp('/todo', fake.asService());
    await app.until(() => !!app.el.querySelector('article h2'), 'suggestion');
    const shown = text(app.el.querySelector('article h2')!);

    await click(app.harness.fixture, button(app.el, "C'est fait"));
    await flushPromises();

    const id = shown === 'Bonde de douche' ? 't1' : 't2';
    expect(fake.callsTo('tasks', 'update').at(-1)!.filters).toContainEqual(['eq', 'id', id]);
    expect(fake.callsTo('fn:notification-action').at(-1)!.payload).toEqual({
      action: 'done',
      taskId: id,
      deviceId: 'device-1',
      alreadyApplied: true,
    });
  });

  it('une tâche supprimée par l’autre téléphone disparaît de la liste', async () => {
    const app = await bootApp('/tasks', fake.asService());
    await app.until(() => text(app.el).includes('Joint du frigo'), 'liste');

    fake.emit('DELETE', { old: { id: 't2' } });
    await app.stable();

    expect(text(app.el)).not.toContain('Joint du frigo');
    expect(text(app.el)).toContain('Bonde de douche');
  });
});
