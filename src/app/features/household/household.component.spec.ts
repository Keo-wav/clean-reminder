import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { FakeSupabase, provideTestBackend } from '../../../testing/fake-supabase';
import { makeSlot, seedReadyDevice } from '../../../testing/fixtures';
import { all, button, choose, click, settle, text, type } from '../../../testing/dom';
import { HouseholdService } from '../../core/household.service';
import { APP_VERSION } from '../../core/version';
import { HouseholdComponent } from './household.component';

async function render(fake = new FakeSupabase()) {
  seedReadyDevice({ profile: { displayName: 'Alex', slots: [makeSlot({ start: '12:30', end: '13:30' })] } });
  TestBed.configureTestingModule({ providers: [provideTestBackend(fake.asService()), provideRouter([])] });
  const fixture = TestBed.createComponent(HouseholdComponent);
  await settle(fixture);
  return { fixture, el: fixture.nativeElement as HTMLElement, fake, household: TestBed.inject(HouseholdService) };
}

describe('HouseholdComponent', () => {
  it('affiche la version de l’app en bas de l’onglet', async () => {
    const { el } = await render();
    const footer = all(el, 'p').at(-1)!;
    expect(text(footer)).toBe(`CeCe v${APP_VERSION}`);
  });

  it('affiche le code foyer (sélectionnable pour le copier) et les membres', async () => {
    const fake = new FakeSupabase();
    fake.respond = (call) =>
      call.target === 'devices' && call.op === 'select'
        ? { data: [{ id: 'device-1', device_name: 'Alex' }, { id: 'd2', device_name: 'Sam' }], error: null }
        : undefined;
    const { el, fixture } = await render(fake);
    await settle(fixture);

    const code = all(el, 'p').find((p) => text(p) === 'APPART-482')!;
    expect(code.classList).toContain('tp-selectable');
    expect(text(el)).toContain('Membres : Alex & Sam');
  });

  it('n’affiche « Enregistrer » qu’après une modification, puis sauvegarde en HH:mm', async () => {
    const { fixture, el, fake, household } = await render();
    expect(() => button(el, /^Enregistrer$/)).toThrow();

    await type(fixture, el.querySelector<HTMLInputElement>('input[name=name]')!, 'Alexandre');
    const endHour = all<HTMLSelectElement>(el, 'tp-slot-editor select')[2]!;
    await choose(fixture, endHour, '14');
    await click(fixture, button(el, /^Enregistrer$/));

    expect(household.profile()).toMatchObject({ displayName: 'Alexandre', slots: [expect.objectContaining({ end: '14:30' })] });
    expect(fake.callsTo('devices', 'upsert')[0]!.payload).toMatchObject({
      device_name: 'Alexandre',
      quiet_slots: [expect.objectContaining({ start: '12:30', end: '14:30' })],
    });
    expect(text(el)).toContain('Enregistré ✓');
    expect(() => button(el, /^Enregistrer$/)).toThrow();
  });

  it('bloque l’enregistrement d’un créneau invalide', async () => {
    const { fixture, el } = await render();
    const endHour = all<HTMLSelectElement>(el, 'tp-slot-editor select')[2]!;
    await choose(fixture, endHour, '08');
    expect(button(el, /^Enregistrer$/).disabled).toBe(true);
  });

  it('partage le code via le presse-papiers si navigator.share est absent', async () => {
    const writeText = jest.fn(async () => undefined);
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const { fixture, el } = await render();

    await click(fixture, button(el, 'Partager le code'));
    await settle(fixture);

    expect(writeText).toHaveBeenCalledWith('APPART-482');
    expect(text(el)).toContain('Copié ✓');
  });

  describe('objectif de la semaine', () => {
    const withGoal = () => {
      const fake = new FakeSupabase();
      fake.respond = (call) =>
        call.target === 'households' && call.op === 'select'
          ? { data: [{ weekly_goal_points: 15, current_reward_label: null }], error: null }
          : undefined;
      return fake;
    };
    const goalInput = (el: HTMLElement) => el.querySelector<HTMLInputElement>('input[name=goal]')!;
    const rewardInput = (el: HTMLElement) => el.querySelector<HTMLInputElement>('input[name=reward]')!;

    it('pré-remplit l’objectif du foyer et enregistre objectif + cadeau', async () => {
      const { fixture, el, fake } = await render(withGoal());
      await settle(fixture);
      expect(text(el)).toContain('Objectif de la semaine');
      expect(goalInput(el).value).toBe('15');
      expect(rewardInput(el).placeholder).toBe('Ex : Commande burgers');
      expect(() => button(el, /^Enregistrer$/)).toThrow(); // rien de modifié

      await type(fixture, goalInput(el), '20');
      await type(fixture, rewardInput(el), 'Massage des pieds');
      await click(fixture, button(el, /^Enregistrer$/));
      await settle(fixture);

      expect(fake.callsTo('households', 'update')[0]).toMatchObject({
        payload: { weekly_goal_points: 20, current_reward_label: 'Massage des pieds' },
        filters: [['eq', 'code', 'APPART-482']],
      });
      expect(text(el)).toContain('Enregistré ✓');
    });

    it('refuse un objectif de 0 ou non entier', async () => {
      const { fixture, el, fake } = await render(withGoal());
      await settle(fixture);

      await type(fixture, goalInput(el), '0');
      expect(button(el, /^Enregistrer$/).disabled).toBe(true);
      await type(fixture, goalInput(el), '2.5');
      expect(button(el, /^Enregistrer$/).disabled).toBe(true);
      await type(fixture, goalInput(el), '');
      expect(button(el, /^Enregistrer$/).disabled).toBe(true);
      expect(fake.callsTo('households', 'update')).toHaveLength(0);
    });
  });
});
