import { TestBed } from '@angular/core/testing';
import { provideTestBackend } from '../../../testing/fake-supabase';
import { daysAgo, makeTask, seedReadyDevice } from '../../../testing/fixtures';
import { all, button, click, settle, text, type } from '../../../testing/dom';
import { I18n } from '../../core/i18n.service';
import { Task } from '../../core/models';
import { TaskStore } from '../../core/task-store.service';
import { TasksComponent } from './tasks.component';

async function render(tasks: Task[], lang: 'fr' | 'en' = 'fr') {
  seedReadyDevice({ tasks, lang });
  TestBed.configureTestingModule({ providers: provideTestBackend() });
  const fixture = TestBed.createComponent(TasksComponent);
  await settle(fixture);
  const el = fixture.nativeElement as HTMLElement;
  const groupTitles = () => all(el, 'h2').map((h) => text(h));
  const card = (title: string) => all(el, '.tp-task-card').find((c) => text(c).includes(title))!;
  return { fixture, el, store: TestBed.inject(TaskStore), groupTitles, card };
}

describe('TasksComponent', () => {
  const kettle = makeTask({ title: 'Bouilloire', room: 'Cuisine', durationMinutes: 2, lastCompletedAt: daysAgo(3) });
  const mirror = makeTask({ title: 'Miroir', room: 'Salle de bain', durationMinutes: 2 });
  const vmc = makeTask({ title: 'VMC', room: 'Salle de bain', durationMinutes: 10, isActive: false });
  const custom = makeTask({ title: 'Garage' });

  it('groupe par pièce dans l’ordre des pièces, « Sans pièce » en dernier', async () => {
    const { groupTitles, el } = await render([custom, mirror, kettle, vmc]);
    expect(groupTitles()).toEqual(['Cuisine', 'Salle de bain', 'Sans pièce']);
    expect(text(el)).toContain('1/4 actives'.replace('1', '3'));
  });

  it('groupe par durée', async () => {
    const { fixture, el, groupTitles } = await render([custom, mirror, kettle, vmc]);
    await click(fixture, button(el, 'Durée'));
    expect(groupTitles()).toEqual(['2 minutes', '5 minutes', '10 minutes']);
  });

  it('suit l’ordre des pièces du foyer, pièces inconnues ensuite', async () => {
    localStorage.setItem('tidypulse.rooms', JSON.stringify({ code: 'APPART-482', rooms: ['Salle de bain', 'Cuisine'] }));
    const attic = makeTask({ title: 'Grenier', room: 'Grenier' });
    const { groupTitles } = await render([custom, kettle, attic, mirror]);
    expect(groupTitles()).toEqual(['Salle de bain', 'Cuisine', 'Grenier', 'Sans pièce']);
  });

  it('trie par ordre alphabétique des titres affichés, sans titres de groupe', async () => {
    const kettleCatalog = makeTask({ title: 'Détartrer la bouilloire', room: 'Cuisine' });
    const apple = makeTask({ title: 'aérer', room: 'Salon' });
    const { fixture, el, groupTitles } = await render([vmc, kettleCatalog, mirror, apple, custom]);
    await click(fixture, button(el, 'A–Z'));
    expect(button(el, 'A–Z').getAttribute('aria-selected')).toBe('true');
    expect(groupTitles()).toEqual([]);
    const order = () => all(el, '.tp-task-card p:first-child').map((p) => text(p));
    expect(order()).toEqual(['aérer', 'Détartrer la bouilloire', 'Garage', 'Miroir', 'VMC']);
    expect(text(el)).toContain('· Salon');

    TestBed.inject(I18n).setLang('en');
    await settle(fixture);
    expect(order()).toEqual(['aérer', 'Descale the kettle', 'Garage', 'Miroir', 'VMC']);
  });

  it('affiche « Fait il y a X jours » et la fréquence', async () => {
    const { card } = await render([kettle]);
    expect(text(card('Bouilloire'))).toContain('Fait il y a 3 jours · Chaque mois');
  });

  it('affiche la pénibilité à côté de la durée (1 pt / 2 pts / 3 pts)', async () => {
    const heavy = makeTask({ title: 'Four', effortPoints: 3 });
    const medium = makeTask({ title: 'Vitres', effortPoints: 2 });
    const { card } = await render([kettle, medium, heavy]);
    const badge = (title: string) => text(card(title).querySelector('.tp-badge')!);
    expect(badge('Bouilloire')).toBe('1 pt');
    expect(badge('Vitres')).toBe('2 pts');
    expect(badge('Four')).toBe('3 pts');
  });

  it('marque une tâche comme faite depuis la carte', async () => {
    const { fixture, card, store } = await render([mirror]);
    await click(fixture, button(card('Miroir'), /comme faite/));
    expect(store.tasks()[0]!.lastCompletedAt).not.toBeNull();
    expect(text(card('Miroir'))).toContain("Fait aujourd'hui");
  });

  it('active / désactive une tâche avec l’interrupteur', async () => {
    const { fixture, card, store } = await render([mirror]);
    const toggle = card('Miroir').querySelector<HTMLInputElement>('input[type=checkbox]')!;
    toggle.click();
    await settle(fixture);
    expect(store.tasks()[0]!.isActive).toBe(false);
  });

  it('ouvre le tiroir d’édition pré-rempli et sauvegarde', async () => {
    const { fixture, el, card, store } = await render([kettle]);

    await click(fixture, button(card('Bouilloire'), 'Modifier'));
    const sheet = el.querySelector('tp-task-sheet')!;
    const input = sheet.querySelector<HTMLInputElement>('input[name=title]')!;
    expect(input.value).toBe('Bouilloire');

    await type(fixture, input, 'Détartrer la bouilloire');
    await click(fixture, button(sheet, 'Enregistrer'));

    expect(store.tasks()[0]!.title).toBe('Détartrer la bouilloire');
    expect(el.querySelector('tp-task-sheet')).toBeNull();
    expect(text(el)).toContain('Tâche enregistrée');
  });

  it('crée une tâche via « ＋ Ajouter »', async () => {
    const { fixture, el, store } = await render([]);
    expect(text(el)).toContain('Aucune tâche');

    await click(fixture, button(el, 'Ajouter'));
    const sheet = el.querySelector('tp-task-sheet')!;
    await type(fixture, sheet.querySelector<HTMLInputElement>('input[name=title]')!, 'Laver les rideaux');
    await click(fixture, button(sheet, 'Ajouter la tâche'));

    expect(store.tasks().map((t) => t.title)).toEqual(['Laver les rideaux']);
  });

  describe('suppression en 2 taps', () => {
    afterEach(() => jest.useRealTimers());

    it('le 1er tap arme le bouton, le 2e supprime', async () => {
      const { fixture, card, store, el } = await render([kettle, mirror]);
      const deleteBtn = () => button(card('Bouilloire'), /Supprimer|Confirmer/);

      await click(fixture, deleteBtn());
      expect(store.tasks()).toHaveLength(2);
      expect(text(deleteBtn())).toBe('Confirmer ?');
      expect(deleteBtn().classList).toContain('tp-action-danger');

      await click(fixture, deleteBtn());
      expect(store.tasks().map((t) => t.title)).toEqual(['Miroir']);
      expect(text(el)).toContain('« Bouilloire » supprimée');
    });

    it('le bouton se désarme après 3 s', async () => {
      const { fixture, card, store } = await render([kettle]);
      jest.useFakeTimers(); // après le rendu : seul le minuteur de désarmement est simulé
      const deleteBtn = () => button(card('Bouilloire'), /Supprimer|Confirmer/);

      deleteBtn().click();
      fixture.detectChanges();
      expect(text(deleteBtn())).toBe('Confirmer ?');

      jest.advanceTimersByTime(3000);
      fixture.detectChanges();
      expect(text(deleteBtn())).toBe('Supprimer');

      deleteBtn().click();
      fixture.detectChanges();
      expect(store.tasks()).toHaveLength(1);
    });

    it('armer une autre carte désarme la précédente', async () => {
      const { fixture, card } = await render([kettle, mirror]);
      await click(fixture, button(card('Bouilloire'), 'Supprimer'));
      await click(fixture, button(card('Miroir'), 'Supprimer'));
      expect(text(button(card('Bouilloire'), /Supprimer|Confirmer/))).toBe('Supprimer');
      expect(text(button(card('Miroir'), /Supprimer|Confirmer/))).toBe('Confirmer ?');
    });
  });

  it('est traduit en anglais (pièces, groupes, actions)', async () => {
    const { el, groupTitles, card } = await render([kettle, custom], 'en');
    expect(groupTitles()).toEqual(['Kitchen', 'No room']);
    expect(text(card('Bouilloire'))).toContain('Done 3 days ago · Every month');
    expect(button(el, 'Edit')).toBeTruthy();
  });
});
