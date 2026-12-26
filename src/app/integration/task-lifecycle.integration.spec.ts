import { TestBed } from '@angular/core/testing';
import { bootApp } from '../../testing/app-harness';
import { all, button, click, text, type } from '../../testing/dom';
import { daysAgo, makeTask, seedReadyDevice } from '../../testing/fixtures';
import { FREQUENCY_STEPS } from '../core/models';
import { TaskStore } from '../core/task-store.service';

describe('Intégration · cycle de vie d’une tâche', () => {
  const kettle = makeTask({ title: 'Détartrer la bouilloire', room: 'Cuisine', durationMinutes: 2, lastCompletedAt: daysAgo(60) });

  beforeEach(() => {
    jest.spyOn(Math, 'random').mockReturnValue(0); // tirage déterministe : la plus urgente
    seedReadyDevice({ tasks: [kettle] });
  });

  it('créer → modifier → faire depuis « À faire » → supprimer', async () => {
    const app = await bootApp('/tasks');
    await app.atUrl('/tasks');
    const fx = app.harness.fixture;
    const card = (title: string) => all(app.el, '.tp-task-card').find((c) => text(c).includes(title));

    // Créer une tâche perso jamais faite (score 1.2)
    await click(fx, button(app.el, '＋ Ajouter'));
    let sheet = app.el.querySelector('tp-task-sheet')!;
    await type(fx, sheet.querySelector<HTMLInputElement>('input[name=title]')!, 'Nettoyer la grille du four');
    await click(fx, button(sheet, '10 min'));
    await click(fx, button(sheet, 'Cuisine'));
    await click(fx, button(sheet, 'Ajouter la tâche'));
    expect(card('Nettoyer la grille du four')).toBeDefined();

    // La modifier : titre + fréquence + changement de pièce
    await click(fx, button(card('Nettoyer la grille du four')!, 'Modifier'));
    sheet = app.el.querySelector('tp-task-sheet')!;
    await type(fx, sheet.querySelector<HTMLInputElement>('input[name=title]')!, 'Grille du four');
    await type(fx, sheet.querySelector<HTMLInputElement>('input[type=range]')!, String(FREQUENCY_STEPS.indexOf(90)));
    await click(fx, button(sheet, 'Salon'));
    await click(fx, button(sheet, 'Enregistrer'));
    const groups = all(app.el, 'h2').map((h) => text(h));
    expect(groups).toEqual(['Cuisine', 'Salon']);
    expect(text(card('Grille du four')!)).toContain('Jamais fait · Chaque trimestre');

    // « À faire » propose la bouilloire (score 2), on la fait
    await click(fx, all<HTMLAnchorElement>(app.el, 'nav a')[0]!);
    await app.atUrl('/todo');
    expect(text(app.el.querySelector('article h2')!)).toBe('Détartrer la bouilloire');
    await click(fx, button(app.el, "C'est fait"));
    expect(text(app.el.querySelector('article h2')!)).toBe('Grille du four');

    // Retour à la liste : l'état est partagé entre les onglets
    await click(fx, all<HTMLAnchorElement>(app.el, 'nav a')[1]!);
    await app.atUrl('/tasks');
    expect(text(card('Détartrer la bouilloire')!)).toContain("Fait aujourd'hui");

    // Suppression en 2 taps
    await click(fx, button(card('Grille du four')!, 'Supprimer'));
    await click(fx, button(card('Grille du four')!, 'Confirmer ?'));
    expect(card('Grille du four')).toBeUndefined();
    expect(TestBed.inject(TaskStore).tasks().map((t) => t.title)).toEqual(['Détartrer la bouilloire']);

    // Tout est persisté localement (rechargement de l'app)
    expect(JSON.parse(localStorage.getItem('tidypulse.tasks')!)).toHaveLength(1);
  });

  it('« Plus tard » retire la tâche de la liste des suggestions pendant 2 h', async () => {
    const app = await bootApp('/todo');
    await app.atUrl('/todo');
    await click(app.harness.fixture, button(app.el, 'Plus tard'));
    expect(text(app.el)).toContain('Toutes les tâches sont reportées');

    await app.router.navigateByUrl('/tasks');
    await app.atUrl('/tasks');
    expect(text(app.el)).toContain('reportée');
  });
});
