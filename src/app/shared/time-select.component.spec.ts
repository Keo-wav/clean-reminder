import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { all, choose, settle } from '../../testing/dom';
import { TimeSelectComponent } from './time-select.component';

@Component({
  imports: [TimeSelectComponent],
  template: `<tp-time-select [(value)]="time" label="Début" />`,
})
class HostComponent {
  readonly time = signal('18:15');
}

async function render(initial: string) {
  const fixture = TestBed.createComponent(HostComponent);
  fixture.componentInstance.time.set(initial);
  await settle(fixture);
  const [hours, minutes] = all<HTMLSelectElement>(fixture.nativeElement, 'select');
  return { fixture, hours: hours!, minutes: minutes! };
}

describe('TimeSelectComponent (24 h)', () => {
  it('propose 24 heures (00 → 23) et des minutes par pas de 5', async () => {
    const { hours, minutes } = await render('18:15');
    expect(Array.from(hours.options).map((o) => o.value)).toEqual(
      Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0')),
    );
    expect(Array.from(minutes.options).map((o) => o.value)).toEqual(
      ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55'],
    );
    expect(hours.textContent).not.toMatch(/AM|PM/i);
  });

  it('sélectionne la valeur initiale dès le premier rendu', async () => {
    const { hours, minutes } = await render('18:15');
    expect(hours.value).toBe('18');
    expect(minutes.value).toBe('15');
  });

  it('émet "HH:mm" quand on change l’heure ou les minutes', async () => {
    const { fixture, hours, minutes } = await render('18:15');

    await choose(fixture, hours, '07');
    expect(fixture.componentInstance.time()).toBe('07:15');

    await choose(fixture, minutes, '45');
    expect(fixture.componentInstance.time()).toBe('07:45');
  });

  it('conserve une minute hors pas (ex. 18:12)', async () => {
    const { minutes } = await render('18:12');
    expect(minutes.value).toBe('12');
    expect(Array.from(minutes.options).map((o) => o.value)).toContain('12');
  });

  it('affiche 00:00 pour une valeur invalide', async () => {
    const { hours, minutes } = await render('n’importe quoi');
    expect([hours.value, minutes.value]).toEqual(['00', '00']);
  });
});
