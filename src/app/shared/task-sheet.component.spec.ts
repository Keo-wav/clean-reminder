import { TestBed } from '@angular/core/testing';
import { provideTestBackend } from '../../testing/fake-supabase';
import { makeTask, seedReadyDevice } from '../../testing/fixtures';
import { button, click, settle, type } from '../../testing/dom';
import { Task } from '../core/models';
import { TaskStore } from '../core/task-store.service';
import { TaskSheetComponent } from './task-sheet.component';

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

describe('TaskSheetComponent', () => {
  it('pré-remplit le formulaire en édition', async () => {
    const task = makeTask({ title: 'Bouilloire', durationMinutes: 2, frequencyDays: 90, room: 'Cuisine' });
    const { el, title } = await render(task);

    expect(el.querySelector('h2')!.textContent).toContain('Modifier la tâche');
    expect(title.value).toBe('Bouilloire');
    expect(button(el, '2 min').classList).toContain('tp-chip-on');
    expect(button(el, '90 j').classList).toContain('tp-chip-on');
    expect(button(el, 'Cuisine').classList).toContain('tp-chip-on');
    expect(el.textContent).toContain('Chaque trimestre');
  });

  it('enregistre les modifications via TaskStore.updateTask', async () => {
    const task = makeTask({ title: 'Bouilloire', room: 'Cuisine' });
    const { fixture, el, store, title, closed, saved } = await render(task);
    const update = jest.spyOn(store, 'updateTask');

    await type(fixture, title, 'Détartrer la bouilloire');
    await click(fixture, button(el, '10 min'));
    await click(fixture, button(el, '7 j'));
    await click(fixture, button(el, 'Sans pièce'));
    await click(fixture, button(el, 'Enregistrer'));

    expect(update).toHaveBeenCalledWith(task.id, {
      title: 'Détartrer la bouilloire',
      durationMinutes: 10,
      frequencyDays: 7,
    });
    expect(store.tasks()[0]).toMatchObject({ title: 'Détartrer la bouilloire', durationMinutes: 10, frequencyDays: 7 });
    expect(saved).toHaveBeenCalledWith('Détartrer la bouilloire');
    expect(closed).toHaveBeenCalled();
  });

  it('affiche le titre du catalogue traduit, sans réécrire celui en base s’il n’est pas modifié', async () => {
    const task = makeTask({ title: 'Descale the kettle', room: 'Cuisine' });
    const { fixture, el, store, title } = await render(task);
    expect(title.value).toBe('Détartrer la bouilloire');

    await click(fixture, button(el, '7 j'));
    await click(fixture, button(el, 'Enregistrer'));

    expect(store.tasks()[0]).toMatchObject({ title: 'Descale the kettle', frequencyDays: 7 });
  });

  it('enregistre le nouveau titre d’une tâche du catalogue renommée', async () => {
    const { fixture, el, store, title } = await render(makeTask({ title: 'Descale the kettle' }));

    await type(fixture, title, 'Détartrer la théière');
    await click(fixture, button(el, 'Enregistrer'));

    expect(store.tasks()[0]!.title).toBe('Détartrer la théière');
  });

  it('crée une tâche (valeurs par défaut 5 min / 30 j) via TaskStore.addTasks', async () => {
    const { fixture, el, store, title } = await render(null);
    expect(el.querySelector('h2')!.textContent).toContain('Nouvelle tâche');

    await type(fixture, title, 'Nettoyer la grille du four');
    await click(fixture, button(el, 'Salon'));
    await click(fixture, button(el, 'Ajouter la tâche'));

    expect(store.tasks()).toEqual([
      expect.objectContaining({ title: 'Nettoyer la grille du four', durationMinutes: 5, frequencyDays: 30, room: 'Salon' }),
    ]);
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
    expect(button(el, 'Kitchen')).toBeTruthy();
  });
});
