import { FakeSupabase } from '../../testing/fake-supabase';
import { bootApp } from '../../testing/app-harness';
import { all, button, click, text, type } from '../../testing/dom';
import { TestBed } from '@angular/core/testing';
import { STARTER_CATALOG } from '../core/catalog';
import { HouseholdService } from '../core/household.service';
import { TaskStore } from '../core/task-store.service';

describe('Intégration · onboarding', () => {
  beforeEach(() => localStorage.setItem('tidypulse.lang', 'fr'));

  it('les gardes renvoient un nouvel appareil vers /setup, quelle que soit l’URL', async () => {
    const app = await bootApp('/tasks');
    await app.atUrl('/setup');
    expect(text(app.el)).toContain('Créer un foyer');
    expect(app.el.querySelector('nav')).toBeNull();
  });

  it('créer un foyer → profil → catalogue → première suggestion', async () => {
    const app = await bootApp('/');
    await app.atUrl('/setup');

    // 1. Créer le foyer
    await click(app.harness.fixture, button(app.el, 'Créer un foyer'));
    await app.atUrl('/setup/profile');
    const code = TestBed.inject(HouseholdService).code()!;
    expect(text(app.el)).toContain(`Foyer ${code}`);

    // Tant que l'onboarding n'est pas fini, les onglets restent inaccessibles
    await app.router.navigateByUrl('/todo');
    await app.atUrl('/setup/profile');

    // 2. Profil : prénom obligatoire, 3 créneaux pré-remplis en 24 h
    const continueBtn = button(app.el, 'Continuer');
    expect(continueBtn.disabled).toBe(true);
    expect(text(app.el)).toContain('12:30 - 13:30 · Semaine');
    expect(text(app.el)).toContain('18:15 - 19:00 · Semaine');
    await type(app.harness.fixture, app.el.querySelector<HTMLInputElement>('#name')!, 'Alex');
    await click(app.harness.fixture, continueBtn);
    await app.atUrl('/setup/catalog');

    // 3. Catalogue : 25 tâches cochées par défaut, on n'en garde que 2
    expect(all(app.el, 'input[type=checkbox]')).toHaveLength(25);
    expect(text(button(app.el, /Activer/))).toBe('Activer 25 micro-tâches');
    await click(app.harness.fixture, button(app.el, 'Tout décocher'));
    const pick = (title: string) =>
      all<HTMLLabelElement>(app.el, 'label').find((l) => text(l).includes(title))!.querySelector('input')!;
    pick('Détartrer la bouilloire').click();
    pick('Nettoyer la bonde de douche').click();
    await app.stable();
    expect(text(button(app.el, /Activer/))).toBe('Activer 2 micro-tâches');
    await click(app.harness.fixture, button(app.el, /Activer/));

    // 4. Arrivée sur « À faire » avec une des deux tâches
    await app.atUrl('/todo');
    const store = TestBed.inject(TaskStore);
    expect(store.tasks().map((t) => t.title).sort()).toEqual(['Détartrer la bouilloire', 'Nettoyer la bonde de douche']);
    expect(['Détartrer la bouilloire', 'Nettoyer la bonde de douche']).toContain(text(app.el.querySelector('article h2')!));
    expect(text(app.el.querySelector('nav')!)).toContain('Toutes les tâches');
    expect(text(app.el)).toMatch(/(Bonjour|Bonsoir) Alex/);

    // Retourner sur /setup une fois prêt renvoie vers l'app
    await app.router.navigateByUrl('/setup');
    await app.atUrl('/todo');
  });

  it('le catalogue est activé en anglais si l’app est en anglais', async () => {
    localStorage.setItem('tidypulse.lang', 'en');
    const app = await bootApp('/');
    await click(app.harness.fixture, button(app.el, 'Create a household'));
    await app.atUrl('/setup/profile');
    await type(app.harness.fixture, app.el.querySelector<HTMLInputElement>('#name')!, 'Alex');
    await click(app.harness.fixture, button(app.el, 'Continue'));
    await app.atUrl('/setup/catalog');
    await click(app.harness.fixture, button(app.el, 'Activate 25'));
    await app.atUrl('/todo');

    const titles = TestBed.inject(TaskStore).tasks().map((t) => t.title);
    expect(titles).toEqual(STARTER_CATALOG.map((c) => c.titleEn));
  });

  describe('rejoindre un foyer (Supabase)', () => {
    it('affiche une erreur pour un code inconnu puis rejoint, sans passer par le catalogue', async () => {
      const fake = new FakeSupabase();
      fake.respond = (call) =>
        call.target === 'rpc:join_household'
          ? { data: (call.payload as { p_code: string }).p_code === 'APPART-482', error: null }
          : undefined;
      const app = await bootApp('/', fake.asService());
      await app.atUrl('/setup');

      await click(app.harness.fixture, button(app.el, 'Rejoindre un foyer'));
      const input = app.el.querySelector<HTMLInputElement>('#code')!;

      await type(app.harness.fixture, input, 'nid-999');
      await click(app.harness.fixture, button(app.el, /^Rejoindre$/));
      await app.until(() => text(app.el).includes('Code introuvable'), 'message d’erreur');

      await type(app.harness.fixture, input, 'appart-482');
      await click(app.harness.fixture, button(app.el, /^Rejoindre$/));
      await app.atUrl('/setup/profile');

      await type(app.harness.fixture, app.el.querySelector<HTMLInputElement>('#name')!, 'Sam');
      await click(app.harness.fixture, button(app.el, 'Continuer'));
      await app.atUrl('/todo');

      const [device] = fake.callsTo('devices', 'upsert');
      expect(device!.payload).toMatchObject({ household_code: 'APPART-482', device_name: 'Sam' });
      for (const slot of (device!.payload as { quiet_slots: { start: string; end: string }[] }).quiet_slots) {
        expect(slot.start).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
        expect(slot.end).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
      }
    });
  });
});
