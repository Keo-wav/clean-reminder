import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FakeSupabase, provideTestBackend } from '../../../testing/fake-supabase';
import { daysAgo, flushPromises, makeSlot, makeTask, seedReadyDevice } from '../../../testing/fixtures';
import { button, click, settle, text } from '../../../testing/dom';
import { Task, TimeSlot } from '../../core/models';
import { TaskStore } from '../../core/task-store.service';
import { TodoComponent } from './todo.component';

async function render(tasks: Task[], options: { slots?: TimeSlot[]; taskParam?: string; random?: number } = {}) {
  jest.spyOn(Math, 'random').mockReturnValue(options.random ?? 0);
  seedReadyDevice({ tasks, profile: options.slots ? { slots: options.slots } : {} });
  TestBed.configureTestingModule({ providers: [provideTestBackend(), provideRouter([])] });
  const fixture = TestBed.createComponent(TodoComponent);
  if (options.taskParam) fixture.componentRef.setInput('task', options.taskParam);
  await settle(fixture);
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, store: TestBed.inject(TaskStore), suggested: () => el.querySelector('article h2')?.textContent?.trim() };
}

describe('TodoComponent', () => {
  const urgent = makeTask({ title: 'Urgent', lastCompletedAt: daysAgo(90), frequencyDays: 30 }); // 3
  const never = makeTask({ title: 'Jamais faite', room: 'Cuisine', durationMinutes: 2 }); // 1.2
  const soon = makeTask({ title: 'Bientôt', lastCompletedAt: daysAgo(20), frequencyDays: 30 }); // 0.67
  const fresh = makeTask({ title: 'Fraîche', lastCompletedAt: daysAgo(1), frequencyDays: 90 }); // 0.01

  it('suggère une tâche du top 3 avec durée, pièce et urgence', async () => {
    const { el, suggested } = await render([fresh, never, soon, urgent], { random: 0.5 });
    expect(suggested()).toBe('Jamais faite');
    expect(text(el)).toContain('2 min');
    expect(text(el)).toContain('Cuisine');
    expect(text(el)).toContain('Jamais fait · Chaque mois');
    expect(text(el)).toContain('À faire en priorité');
  });

  it('ne suggère jamais une tâche hors top 3', async () => {
    const { suggested } = await render([fresh, never, soon, urgent], { random: 0.999 });
    expect(suggested()).toBe('Bientôt');
  });

  it('« C’est fait ! » met à jour la tâche et propose la suivante', async () => {
    const { fixture, el, store, suggested } = await render([urgent, never]);
    expect(suggested()).toBe('Urgent');

    await click(fixture, button(el, "C'est fait"));

    expect(store.tasks().find((t) => t.id === urgent.id)!.lastCompletedAt).not.toBeNull();
    expect(suggested()).toBe('Jamais faite');
    expect(text(el)).toContain('Bravo');
  });

  it('« Plus tard » snooze 2 h et propose une autre tâche', async () => {
    const { fixture, el, store, suggested } = await render([urgent, never]);

    await click(fixture, button(el, 'Plus tard'));

    expect(store.tasks().find((t) => t.id === urgent.id)!.snoozedUntil).not.toBeNull();
    expect(suggested()).toBe('Jamais faite');
    expect(text(el)).toContain('Reportée de 2 h');
  });

  it('« Autre tâche » fait défiler sans rien modifier, puis recommence le tour', async () => {
    const { fixture, el, store, suggested } = await render([urgent, never, soon]);
    const seen = [suggested()];
    for (let i = 0; i < 3; i++) {
      await click(fixture, button(el, 'Autre tâche'));
      seen.push(suggested());
    }
    expect(seen).toEqual(['Urgent', 'Jamais faite', 'Bientôt', 'Urgent']);
    expect(store.tasks().every((t) => t.lastCompletedAt === urgent.lastCompletedAt || t.id !== urgent.id)).toBe(true);
    expect(store.tasks().every((t) => t.snoozedUntil === null)).toBe(true);
  });

  it('désactive « Autre tâche » s’il n’y a qu’une tâche', async () => {
    const { el } = await render([never]);
    expect(button(el, 'Autre tâche').disabled).toBe(true);
  });

  it('ouvre directement la tâche demandée par la notification (?task=)', async () => {
    const { suggested } = await render([urgent, never, soon], { taskParam: soon.id });
    expect(suggested()).toBe('Bientôt');
  });

  it('« C’est fait ! » affiche les points gagnés (pénibilité)', async () => {
    const heavy = makeTask({ title: 'Four', lastCompletedAt: daysAgo(90), effortPoints: 3 });
    const { fixture, el } = await render([heavy]);
    expect(el.querySelector('.tp-bonus')).toBeNull();

    await click(fixture, button(el, "C'est fait"));

    expect(text(el)).toContain('Bravo ! +3 pts 🎉');
  });

  describe('bonus « Réactivité » (notification reçue il y a moins de 30 min)', () => {
    const toRow = (t: Task) => ({
      id: t.id,
      household_code: t.householdCode,
      title: t.title,
      duration_minutes: t.durationMinutes,
      frequency_days: t.frequencyDays,
      room: t.room ?? null,
      last_completed_at: t.lastCompletedAt,
      snoozed_until: t.snoozedUntil,
      is_active: t.isActive,
      effort_points: t.effortPoints,
    });

    async function renderNotified(task: Task, minutesAgo: number) {
      jest.spyOn(Math, 'random').mockReturnValue(0);
      seedReadyDevice({ tasks: [task] });
      const fake = new FakeSupabase();
      fake.respond = (call) => {
        if (call.target === 'tasks' && call.op === 'select') return { data: [toRow(task)], error: null };
        if (call.target === 'devices' && call.op === 'select') {
          const at = new Date(Date.now() - minutesAgo * 60_000).toISOString();
          return { data: [{ last_notified_at: at, last_notified_task_id: task.id }], error: null };
        }
        return undefined;
      };
      TestBed.configureTestingModule({ providers: [provideTestBackend(fake.asService()), provideRouter([])] });
      const fixture = TestBed.createComponent(TodoComponent);
      await settle(fixture);
      await flushPromises(10);
      await settle(fixture);
      return { fixture, el: fixture.nativeElement as HTMLElement, fake };
    }

    const notifiedTask = makeTask({ title: 'Miroir', lastCompletedAt: daysAgo(90), effortPoints: 2 });

    it('affiche la pastille ⚡ +1 sur la tâche notifiée', async () => {
      const { el } = await renderNotified(notifiedTask, 10);
      const badge = el.querySelector('.tp-bonus')!;
      expect(text(badge)).toBe('⚡ +1');
      expect(badge.getAttribute('aria-label')).toContain('Bonus réactivité');
    });

    it('pas de pastille après 30 min', async () => {
      const { el } = await renderNotified(notifiedTask, 31);
      expect(el.querySelector('.tp-bonus')).toBeNull();
    });

    it('« C’est fait ! » affiche +3 pts ⚡ et enregistre le bonus', async () => {
      const { fixture, el, fake } = await renderNotified(notifiedTask, 10);

      await click(fixture, button(el, "C'est fait"));

      expect(text(el)).toContain('Bravo ! +3 pts ⚡');
      expect(fake.callsTo('task_completions', 'insert')[0]!.payload).toMatchObject({ base_points: 2, bonus_points: 1 });
    });
  });

  it('affiche un état vide quand tout est snoozé', async () => {
    const snoozed = makeTask({ snoozedUntil: new Date(Date.now() + 3_600_000).toISOString() });
    const { el } = await render([snoozed]);
    expect(text(el)).toContain("Rien à faire pour l'instant");
    expect(text(el)).toContain('Toutes les tâches sont reportées');
  });

  describe('badge de créneau (24 h)', () => {
    afterEach(() => jest.useRealTimers());

    it('indique le créneau en cours', async () => {
      jest.useFakeTimers({ now: new Date(2026, 11, 14, 12, 45), advanceTimers: true });
      const { el } = await render([never], { slots: [makeSlot({ start: '12:30', end: '13:30' })] });
      expect(text(el)).toContain("Créneau creux · jusqu'à 13:30");
    });

    it('indique le prochain créneau en HH:mm, avec le jour s’il est demain ou après', async () => {
      jest.useFakeTimers({ now: new Date(2026, 11, 18, 20, 0), advanceTimers: true }); // vendredi soir
      const { el } = await render([never], { slots: [makeSlot({ start: '18:15', end: '19:00' })] });
      expect(text(el)).toContain('Prochain : Lun 18:15');
      expect(text(el)).not.toMatch(/AM|PM/);
    });
  });
});
