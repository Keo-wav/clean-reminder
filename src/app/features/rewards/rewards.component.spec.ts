import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FakeSupabase, provideTestBackend } from '../../../testing/fake-supabase';
import { flushPromises, HOUSEHOLD, seedReadyDevice } from '../../../testing/fixtures';
import { all, button, click, settle, text } from '../../../testing/dom';
import { formatHHmm } from '../../core/slots';
import { RewardsComponent } from './rewards.component';

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();
let seq = 0;
const row = (overrides: Record<string, unknown> = {}) => ({
  id: `c${++seq}`,
  household_code: HOUSEHOLD,
  task_id: 't1',
  task_title: 'Détartrer la bouilloire',
  completed_by: 'Alex',
  base_points: 2,
  bonus_points: 0,
  completed_at: minutesAgo(1),
  ...overrides,
});

async function render(
  options: { goal?: number; reward?: string | null; completions?: unknown[]; lang?: 'fr' | 'en'; local?: boolean } = {},
) {
  seedReadyDevice({ lang: options.lang });
  const fake = new FakeSupabase();
  fake.respond = (call) => {
    if (call.target === 'households' && call.op === 'select') {
      return { data: [{ weekly_goal_points: options.goal ?? 15, current_reward_label: options.reward ?? null }], error: null };
    }
    if (call.target === 'task_completions' && call.op === 'select') return { data: options.completions ?? [], error: null };
    return undefined;
  };
  TestBed.configureTestingModule({
    providers: [provideTestBackend(options.local ? undefined : fake.asService()), provideRouter([])],
  });
  const fixture = TestBed.createComponent(RewardsComponent);
  await settle(fixture);
  await flushPromises(10);
  await settle(fixture);
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, fake, items: () => all(el, 'li') };
}

describe('RewardsComponent', () => {
  // 12 pts : 3 + 1⚡, 2, 2, 3 + 1⚡ → base 10 + bonus 2
  const week = [
    row({ task_title: 'Four', base_points: 3, bonus_points: 1, completed_at: minutesAgo(5), completed_by: 'Sam' }),
    row({ task_title: 'Vitres', completed_at: minutesAgo(30) }),
    row({ task_title: 'Miroir', completed_at: minutesAgo(60), completed_by: null }),
    row({ task_title: 'Descale the kettle', base_points: 3, bonus_points: 1, completed_at: minutesAgo(2) }),
  ];

  it('affiche la jauge X / Y pts, le nombre de tâches et le détail base + bonus', async () => {
    const { el } = await render({ completions: week });
    expect(text(el)).toContain('12 / 15 pts');
    expect(text(el)).toContain('4 tâches réalisées');
    expect(text(el)).toContain('10 de base + 2 bonus ⚡');
    const meter = el.querySelector('[role=meter]')!;
    expect(meter.getAttribute('aria-valuenow')).toBe('12');
    expect(meter.getAttribute('aria-valuemax')).toBe('15');
    expect((meter.firstElementChild as HTMLElement).style.width).toBe('80%');
  });

  it('invite à définir le cadeau dans Foyer s’il est vide', async () => {
    const { el } = await render();
    expect(text(el)).toContain('Pas encore de cadeau');
    expect(el.querySelector('a[href="/household"]')).toBeTruthy();
    expect(text(el)).toContain('0 / 15 pts');
    expect(text(el)).toContain('Aucune tâche validée cette semaine');
  });

  it('affiche le cadeau tant que l’objectif n’est pas atteint', async () => {
    const { el } = await render({ reward: 'Commande burgers', completions: week });
    expect(text(el)).toContain('Cadeau de la semaine');
    expect(text(el)).toContain('🎁 Commande burgers');
    expect(text(el)).not.toContain('Objectif atteint');
  });

  it('bannière de célébration quand X ≥ Y', async () => {
    const { el } = await render({ goal: 12, reward: 'Massage des pieds', completions: week });
    const banner = el.querySelector('[role=status]')!;
    expect(text(banner)).toContain('Objectif atteint ! 🎉');
    expect(text(banner)).toContain('« Massage des pieds »');
  });

  it('historique : plus récent d’abord, prénom, jour + HH:mm, points et ⚡', async () => {
    const { items } = await render({ completions: week });
    const titles = items().map((li) => text(li.querySelector('p')!));
    expect(titles).toEqual(['Détartrer la bouilloire', 'Four', 'Vitres', 'Miroir']); // titre du catalogue traduit

    const first = items()[0]!;
    const d = new Date(week[3]!.completed_at as string);
    expect(text(first)).toContain(`Alex · ${['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'][d.getDay()]} ${formatHHmm(d)}`);
    expect(text(first)).toMatch(/\d{2}:\d{2}/);
    expect(text(first)).not.toMatch(/AM|PM/);
    expect(text(first)).toContain('+4 pts');
    expect(first.querySelector('.tp-bonus')).toBeTruthy();

    const vitres = items()[2]!;
    expect(text(vitres)).toContain('+2 pts');
    expect(vitres.querySelector('.tp-bonus')).toBeNull();
    expect(text(items()[3]!)).not.toContain('·'); // pas de prénom
  });

  it('supprime une validation en 2 taps', async () => {
    const { fixture, el, fake, items } = await render({ completions: week });
    const del = () => button(el, 'Supprimer la validation « Vitres »');

    await click(fixture, del());
    expect(text(del())).toBe('Confirmer ?');
    expect(fake.callsTo('task_completions', 'delete')).toHaveLength(0);

    await click(fixture, del());
    expect(items()).toHaveLength(3);
    expect(text(el)).toContain('10 / 15 pts');
    expect(fake.callsTo('task_completions', 'delete')).toHaveLength(1);
    expect(text(el)).toContain('Validation supprimée');
  });

  it('se met à jour en direct quand l’autre téléphone valide une tâche', async () => {
    const { fixture, el, fake } = await render();
    fake.emit('INSERT', { new: row({ base_points: 3, bonus_points: 1 }) }, 'task_completions');
    await settle(fixture);
    expect(text(el)).toContain('4 / 15 pts');
  });

  it('est traduit en anglais', async () => {
    const { el } = await render({ lang: 'en', completions: [week[1]] });
    expect(text(el)).toContain('Weekly goal');
    expect(text(el)).toContain('2 / 15 pts');
    expect(text(el)).toContain('1 task done');
    expect(text(el)).toContain('No treat set');
    expect(button(el, 'Delete the completion “Vitres”')).toBeTruthy();
  });

  it('mode local : explique que la synchro est nécessaire', async () => {
    const { el } = await render({ local: true });
    expect(text(el)).toContain('mode local');
    expect(el.querySelector('[role=meter]')).toBeNull();
  });
});
