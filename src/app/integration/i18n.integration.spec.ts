import { TestBed } from '@angular/core/testing';
import { bootApp } from '../../testing/app-harness';
import { all, button, click, text, type } from '../../testing/dom';
import { makeSlot, makeTask, seedReadyDevice } from '../../testing/fixtures';
import { STARTER_CATALOG } from '../core/catalog';
import { TaskStore } from '../core/task-store.service';

describe('Intégration · switch FR / EN', () => {
  beforeEach(() =>
    seedReadyDevice({
      lang: 'fr',
      tasks: [
        makeTask({ title: 'Détartrer la bouilloire', room: 'Cuisine' }),
        makeTask({ title: 'Arroser les plantes', room: 'Salon' }),
      ],
      profile: { slots: [makeSlot({ days: [0, 6], start: '10:30', end: '11:30' })] },
    }),
  );

  it('traduit toute l’interface à chaud, sans toucher aux données', async () => {
    const app = await bootApp('/household');
    await app.atUrl('/household');
    const fx = app.harness.fixture;
    const nav = () => all(app.el, 'nav a').map((a) => text(a));

    expect(nav()).toEqual(['À faire', 'Tâches', 'Objectif', 'Foyer']);
    expect(text(app.el)).toContain('10:30 - 11:30 · Week-end');

    await click(fx, button(app.el, 'en'));

    expect(nav()).toEqual(['To do', 'All tasks', 'Rewards', 'Home']);
    expect(text(app.el.querySelector('h1')!)).toBe('Home & time slots');
    expect(text(app.el)).toContain('10:30 - 11:30 · Weekend');
    expect(document.documentElement.lang).toBe('en');

    await app.router.navigateByUrl('/tasks');
    await app.atUrl('/tasks');
    expect(text(app.el)).toContain('Kitchen');
    expect(text(app.el)).toContain('Descale the kettle'); // tâche du catalogue : affichage traduit…
    expect(text(app.el)).toContain('Arroser les plantes'); // …tâche personnalisée : telle quelle
    const stored = TestBed.inject(TaskStore).tasks().map((t) => t.title);
    expect(stored).toEqual(['Détartrer la bouilloire', 'Arroser les plantes']);
    expect(text(app.el)).not.toMatch(/AM|PM/);
  });

  it('traduit les micro-tâches d’un foyer configuré en anglais puis passé en français', async () => {
    localStorage.clear();
    localStorage.setItem('tidypulse.lang', 'en');
    const app = await bootApp('/');
    const fx = app.harness.fixture;
    await app.atUrl('/setup');
    await click(fx, button(app.el, 'Create a household'));
    await app.atUrl('/setup/profile');
    await type(fx, app.el.querySelector<HTMLInputElement>('#name')!, 'Alex');
    await click(fx, button(app.el, 'Continue'));
    await app.atUrl('/setup/catalog');
    await click(fx, button(app.el, 'Activate 25'));
    await app.atUrl('/todo');
    expect(STARTER_CATALOG.map((c) => c.titleEn)).toContain(text(app.el.querySelector('article h2')!));

    await app.router.navigateByUrl('/household');
    await app.atUrl('/household');
    await click(fx, button(app.el, 'fr'));

    await app.router.navigateByUrl('/todo');
    await app.atUrl('/todo');
    expect(STARTER_CATALOG.map((c) => c.title)).toContain(text(app.el.querySelector('article h2')!));

    await app.router.navigateByUrl('/tasks');
    await app.atUrl('/tasks');
    const cards = all(app.el, '.tp-task-card').map((c) => text(c.querySelector('p')!));
    expect(cards.sort()).toEqual(STARTER_CATALOG.map((c) => c.title).sort());
    const labels = all(app.el, '.tp-task-card [aria-label]').map((e) => e.getAttribute('aria-label')!);
    for (const { titleEn } of STARTER_CATALOG) expect(labels.join('|')).not.toContain(titleEn);
  });

  it('mémorise la langue au redémarrage', async () => {
    let app = await bootApp('/household');
    await app.atUrl('/household');
    await click(app.harness.fixture, button(app.el, 'en'));

    TestBed.resetTestingModule();
    app = await bootApp('/todo');
    await app.atUrl('/todo');
    expect(text(app.el.querySelector('h1')!)).toBe('To do');
  });
});
