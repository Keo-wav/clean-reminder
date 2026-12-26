import { TestBed } from '@angular/core/testing';
import { provideTestBackend } from '../../testing/fake-supabase';
import { makeTask, seedReadyDevice } from '../../testing/fixtures';
import { button, click, settle, type } from '../../testing/dom';
import { FREQUENCY_STEPS, Task } from '../core/models';
import { TaskStore } from '../core/task-store.service';
import { nearestStep, TaskSheetComponent } from './task-sheet.component';

async function render(task: Task | null) {
  seedReadyDevice({ tasks: task ? [task] : [] });
  TestBed.configureTestingModule({ providers: provideTestBackend() });
  const store = TestBed.inject(TaskStore);
  const fixture = TestBed.createComponent(TaskSheetComponent);
  fixture.componentRef.setInput('task', task);
  const closed = jest.fn();
  const saved = jest.fn();
  fixture.componentInstance.closed.subscribe(closed);
  fixture.componentInstance.saved.subscribe(saved);
  await settle(fixture);
  const el = fixture.nativeElement as HTMLElement;
  return { fixture, el, store, closed, saved, title: el.querySelector<HTMLInputElement>('input[name=title]')! };
}

function slider(el: HTMLElement): HTMLInputElement {
  return el.querySelector<HTMLInputElement>('input[type=range]')!;
}

/** Place le slider sur le cran correspondant à `days` (doit être un cran exact). */
async function slide(fixture: Parameters<typeof type>[0], el: HTMLElement, days: number): Promise<void> {
  const index = FREQUENCY_STEPS.indexOf(days);
  if (index < 0) throw new Error(`${days} j n'est pas un cran du slider`);
  await type(fixture, slider(el), String(index));
}

describe('TaskSheetComponent', () => {
  it('pré-remplit le formulaire en édition', async () => {
    const task = makeTask({ title: 'Bouilloire', durationMinutes: 2, frequencyDays: 90, room: 'Cuisine', effortPoints: 2 });
    const { el, title } = await render(task);

    expect(el.querySelector('h2')!.textContent).toContain('Modifier la tâche');
    expect(title.value).toBe('Bouilloire');
    expect(button(el, '2 min').classList).toContain('tp-chip-on');
    expect(button(el, '2 pts').classList).toContain('tp-chip-on');
    expect(button(el, '2 pts').getAttribute('aria-pressed')).toBe('true');
    expect(button(el, '1 pt').getAttribute('aria-pressed')).toBe('false');
    expect(el.textContent).toContain('Pénibilité');
    expect(slider(el).value).toBe(String(FREQUENCY_STEPS.indexOf(90)));
    expect(slider(el).getAttribute('aria-valuetext')).toBe('Chaque trimestre');
    expect(button(el, 'Cuisine').classList).toContain('tp-chip-on');
    expect(el.textContent).toContain('Chaque trimestre');
  });

  it('enregistre les modifications via TaskStore.updateTask', async () => {
    const task = makeTask({ title: 'Bouilloire', room: 'Cuisine' });
    const { fixture, el, store, title, closed, saved } = await render(task);
    const update = jest.spyOn(store, 'updateTask');

    await type(fixture, title, 'Détartrer la bouilloire');
    await click(fixture, button(el, '10 min'));
    await slide(fixture, el, 7);
    await click(fixture, button(el, 'Sans pièce'));
    await click(fixture, button(el, '3 pts'));
    await click(fixture, button(el, 'Enregistrer'));

    expect(update).toHaveBeenCalledWith(task.id, {
      title: 'Détartrer la bouilloire',
      durationMinutes: 10,
      frequencyDays: 7,
      effortPoints: 3,
    });
    expect(store.tasks()[0]).toMatchObject({
      title: 'Détartrer la bouilloire',
      durationMinutes: 10,
      frequencyDays: 7,
      effortPoints: 3,
    });
    expect(saved).toHaveBeenCalledWith('Détartrer la bouilloire');
    expect(closed).toHaveBeenCalled();
  });

  it('affiche le titre du catalogue traduit, sans réécrire celui en base s’il n’est pas modifié', async () => {
    const task = makeTask({ title: 'Descale the kettle', room: 'Cuisine' });
    const { fixture, el, store, title } = await render(task);
    expect(title.value).toBe('Détartrer la bouilloire');

    await slide(fixture, el, 7);
    await click(fixture, button(el, 'Enregistrer'));

    expect(store.tasks()[0]).toMatchObject({ title: 'Descale the kettle', frequencyDays: 7 });
  });

  it('enregistre le nouveau titre d’une tâche du catalogue renommée', async () => {
    const { fixture, el, store, title } = await render(makeTask({ title: 'Descale the kettle' }));

    await type(fixture, title, 'Détartrer la théière');
    await click(fixture, button(el, 'Enregistrer'));

    expect(store.tasks()[0]!.title).toBe('Détartrer la théière');
  });

  it('crée une tâche (valeurs par défaut 5 min / 30 j / 1 pt) via TaskStore.addTasks', async () => {
    const { fixture, el, store, title } = await render(null);
    expect(el.querySelector('h2')!.textContent).toContain('Nouvelle tâche');
    expect(button(el, '1 pt').classList).toContain('tp-chip-on');

    await type(fixture, title, 'Nettoyer la grille du four');
    await click(fixture, button(el, 'Salon'));
    await click(fixture, button(el, 'Ajouter la tâche'));

    expect(store.tasks()).toEqual([
      expect.objectContaining({
        title: 'Nettoyer la grille du four',
        durationMinutes: 5,
        frequencyDays: 30,
        room: 'Salon',
        effortPoints: 1,
      }),
    ]);
  });

  it('crée une tâche avec la pénibilité choisie', async () => {
    const { fixture, el, store, title } = await render(null);

    await type(fixture, title, 'Laver les vitres');
    await click(fixture, button(el, '3 pts'));
    await click(fixture, button(el, 'Ajouter la tâche'));

    expect(store.tasks()[0]).toMatchObject({ title: 'Laver les vitres', effortPoints: 3 });
  });

  it('règle une fréquence au jour près avec le slider', async () => {
    const { fixture, el, store } = await render(makeTask({ title: 'Plantes', frequencyDays: 15 }));
    expect(slider(el).value).toBe(String(FREQUENCY_STEPS.indexOf(15)));
    expect(el.textContent).toContain('Toutes les 2 semaines');

    await slide(fixture, el, 12);
    expect(el.textContent).toContain('Tous les 12 jours');
    await slide(fixture, el, 1);
    expect(slider(el).getAttribute('aria-valuetext')).toBe('Tous les jours');
    await slide(fixture, el, 12);
    await click(fixture, button(el, 'Enregistrer'));

    expect(store.tasks()[0]!.frequencyDays).toBe(12);
  });

  it('garde une fréquence hors des crans tant que le slider n’est pas touché', async () => {
    const { fixture, el, store } = await render(makeTask({ title: 'Plantes', frequencyDays: 40 }));
    expect(el.textContent).toContain('Tous les 40 jours');
    expect(slider(el).value).toBe(String(FREQUENCY_STEPS.indexOf(45)));

    await click(fixture, button(el, '10 min'));
    await click(fixture, button(el, 'Enregistrer'));

    expect(store.tasks()[0]!.frequencyDays).toBe(40);
  });

  it('nearestStep renvoie le cran le plus proche', () => {
    expect(FREQUENCY_STEPS[nearestStep(1)]).toBe(1);
    expect(FREQUENCY_STEPS[nearestStep(25)]).toBe(21);
    expect(FREQUENCY_STEPS[nearestStep(29)]).toBe(30);
    expect(FREQUENCY_STEPS[nearestStep(300)]).toBe(365);
  });

  it('propose les pièces du foyer, y compris une pièce ajoutée', async () => {
    localStorage.setItem('tidypulse.rooms', JSON.stringify({ code: 'APPART-482', rooms: ['Cuisine', 'Buanderie'] }));
    const { fixture, el, store, title } = await render(null);
    expect(button(el, 'Buanderie')).toBeTruthy();
    expect(() => button(el, 'Salon')).toThrow();

    await type(fixture, title, 'Nettoyer le filtre du sèche-linge');
    await click(fixture, button(el, 'Buanderie'));
    await click(fixture, button(el, 'Ajouter la tâche'));

    expect(store.tasks()[0]!.room).toBe('Buanderie');
  });

  it('garde la pièce d’une tâche même si elle n’est plus dans la liste du foyer', async () => {
    localStorage.setItem('tidypulse.rooms', JSON.stringify({ code: 'APPART-482', rooms: ['Cuisine'] }));
    const { el } = await render(makeTask({ title: 'Lit', room: 'Chambre' }));
    expect(button(el, 'Chambre').classList).toContain('tp-chip-on');
  });

  it('désactive l’enregistrement sans titre', async () => {
    const { fixture, el, title } = await render(null);
    await type(fixture, title, '   ');
    expect(button(el, 'Ajouter la tâche').disabled).toBe(true);
  });

  it('se ferme via Annuler, le fond ou Échap', async () => {
    const { fixture, el, closed } = await render(null);

    await click(fixture, button(el, 'Annuler'));
    await click(fixture, el.querySelector<HTMLElement>('[aria-hidden=true].fixed')!);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle(fixture);

    expect(closed).toHaveBeenCalledTimes(3);
  });

  it('est traduit en anglais', async () => {
    localStorage.setItem('tidypulse.lang', 'en');
    seedReadyDevice({ lang: 'en' });
    TestBed.configureTestingModule({ providers: provideTestBackend() });
    const fixture = TestBed.createComponent(TaskSheetComponent);
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;

    expect(el.textContent).toContain('New task');
    expect(el.textContent).toContain('Ideal frequency');
    expect(el.textContent).toContain('Effort');
    expect(button(el, '2 pts')).toBeTruthy();
    expect(button(el, 'Kitchen')).toBeTruthy();
  });
});
