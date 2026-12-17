import { Component, inject } from '@angular/core';
import { I18n, LANGS } from '../core/i18n.service';

@Component({
  selector: 'tp-lang-switch',
  template: `
    <div class="flex rounded-full bg-soft p-1 text-xs font-semibold" role="radiogroup" [attr.aria-label]="i18n.t().common.language">
      @for (l of langs; track l) {
        <button type="button" role="radio" class="rounded-full px-2.5 py-1.5 uppercase tracking-wide transition"
          [class.tp-seg-on]="i18n.lang() === l" [class.text-muted]="i18n.lang() !== l"
          [attr.aria-checked]="i18n.lang() === l" (click)="i18n.setLang(l)">{{ l }}</button>
      }
    </div>
  `,
})
export class LangSwitchComponent {
  protected readonly i18n = inject(I18n);
  protected readonly langs = LANGS;
}
