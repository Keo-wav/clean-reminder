import { TestBed } from '@angular/core/testing';
import { button, click, settle } from '../../testing/dom';
import { I18n } from '../core/i18n.service';
import { LangSwitchComponent } from './lang-switch.component';

describe('LangSwitchComponent', () => {
  it('bascule FR ⇄ EN et reflète l’état sélectionné', async () => {
    localStorage.setItem('tidypulse.lang', 'fr');
    const fixture = TestBed.createComponent(LangSwitchComponent);
    await settle(fixture);
    const el = fixture.nativeElement as HTMLElement;
    const i18n = TestBed.inject(I18n);

    expect(button(el, 'fr').getAttribute('aria-checked')).toBe('true');

    await click(fixture, button(el, 'en'));

    expect(i18n.lang()).toBe('en');
    expect(button(el, 'en').getAttribute('aria-checked')).toBe('true');
    expect(button(el, 'fr').getAttribute('aria-checked')).toBe('false');
    expect(el.querySelector('[role=radiogroup]')!.getAttribute('aria-label')).toBe('Language');
  });
});
