import { TestBed } from '@angular/core/testing';
import { bootApp } from '../../testing/app-harness';
import { all, button, click, text } from '../../testing/dom';
import { makeSlot, makeTask, seedReadyDevice } from '../../testing/fixtures';

describe('Intégration · switch FR / EN', () => {
  beforeEach(() =>
    seedReadyDevice({
      lang: 'fr',
      tasks: [makeTask({ title: 'Détartrer la bouilloire', room: 'Cuisine' })],
      profile: { slots: [makeSlot({ days: [0, 6], start: '10:30', end: '11:30' })] },
    }),
  );

  it('traduit toute l’interface à chaud, sans toucher aux données', async () => {
    const app = await bootApp('/household');
    await app.atUrl('/household');
    const fx = app.harness.fixture;
    const nav = () => all(app.el, 'nav a').map((a) => text(a));

    expect(nav()).toEqual(['À faire', 'Toutes les tâches', 'Foyer']);
    expect(text(app.el)).toContain('10:30 - 11:30 · Week-end');

    await click(fx, button(app.el, 'en'));

    expect(nav()).toEqual(['To do', 'All tasks', 'Home']);
    expect(text(app.el.querySelector('h1')!)).toBe('Home & time slots');
    expect(text(app.el)).toContain('10:30 - 11:30 · Weekend');
    expect(document.documentElement.lang).toBe('en');

    await app.router.navigateByUrl('/tasks');
    await app.atUrl('/tasks');
    expect(text(app.el)).toContain('Kitchen');
    expect(text(app.el)).toContain('Détartrer la bouilloire'); // la donnée n'est pas traduite
    expect(text(app.el)).not.toMatch(/AM|PM/);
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
