import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { makeSlot } from '../../testing/fixtures';
import { all, button, choose, click, settle, text } from '../../testing/dom';
import { TimeSlot } from '../core/models';
import { SlotEditorComponent } from './slot-editor.component';

@Component({
  imports: [SlotEditorComponent],
  template: `<tp-slot-editor [(slots)]="slots" />`,
})
class HostComponent {
  readonly slots = signal<TimeSlot[]>([makeSlot()]);
}

async function render(slots: TimeSlot[] = [makeSlot()]) {
  localStorage.setItem('tidypulse.lang', 'fr');
  const fixture = TestBed.createComponent(HostComponent);
  fixture.componentInstance.slots.set(slots);
  await settle(fixture);
  return { fixture, el: fixture.nativeElement as HTMLElement, slots: fixture.componentInstance.slots };
}

describe('SlotEditorComponent', () => {
  it('affiche la plage en 24 h et le préréglage de jours', async () => {
    const { el } = await render([makeSlot({ start: '18:15', end: '19:00' })]);
    expect(text(el)).toContain('18:15 - 19:00 · Semaine');
  });

  it('ajoute un créneau 18:15 - 19:00 en semaine', async () => {
    const { fixture, el, slots } = await render([]);
    expect(text(el)).toContain('Aucun créneau');

    await click(fixture, button(el, 'Ajouter un créneau'));

    expect(slots()).toEqual([expect.objectContaining({ days: [1, 2, 3, 4, 5], start: '18:15', end: '19:00' })]);
  });

  it('supprime un créneau', async () => {
    const { fixture, el, slots } = await render();
    await click(fixture, button(el, 'Supprimer le créneau'));
    expect(slots()).toEqual([]);
  });

  it('modifie l’heure de fin via le sélecteur 24 h', async () => {
    const { fixture, el, slots } = await render();
    const endHour = all<HTMLSelectElement>(el, 'select')[2]!;
    await choose(fixture, endHour, '14');
    expect(slots()[0]!.end).toBe('14:30');
  });

  it('applique un préréglage puis bascule un jour individuel', async () => {
    const { fixture, el, slots } = await render();

    await click(fixture, button(el, 'Week-end'));
    expect([...slots()[0]!.days].sort()).toEqual([0, 6]);

    await click(fixture, button(el, /^Mer$/));
    expect([...slots()[0]!.days].sort()).toEqual([0, 3, 6]);
    expect(text(el)).toContain('Mer, Sam, Dim');
  });

  it('signale un créneau invalide (fin avant début)', async () => {
    const { el } = await render([makeSlot({ start: '19:00', end: '18:00' })]);
    expect(text(el)).toContain('Choisis au moins un jour et une fin après le début.');
  });
});
