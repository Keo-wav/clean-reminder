import { Component, computed, input, model } from '@angular/core';
import { normalizeHHmm } from '../core/slots';

const pad = (n: number) => String(n).padStart(2, '0');
const HOURS = Array.from({ length: 24 }, (_, h) => pad(h));
const MINUTES = Array.from({ length: 12 }, (_, i) => pad(i * 5));

/**
 * Sélecteur d'heure 24 h (HH:mm). Remplace <input type="time"> dont l'affichage suit
 * la locale du téléphone (AM/PM sur un Android en anglais US).
 */
@Component({
  selector: 'tp-time-select',
  template: `
    <div class="tp-input flex items-center justify-center gap-1 px-2 py-2 font-mono text-lg tabular-nums" role="group"
      [attr.aria-label]="label()">
      <select class="tp-time-part" (change)="set($any($event.target).value, minute())"
        [attr.aria-label]="label() + ' – ' + hoursLabel()">
        @for (h of hours; track h) { <option [value]="h" [selected]="h === hour()">{{ h }}</option> }
      </select>
      <span class="text-zinc-500">:</span>
      <select class="tp-time-part" (change)="set(hour(), $any($event.target).value)"
        [attr.aria-label]="label() + ' – ' + minutesLabel()">
        @for (m of minutes(); track m) { <option [value]="m" [selected]="m === minute()">{{ m }}</option> }
      </select>
    </div>
  `,
})
export class TimeSelectComponent {
  /** Toujours "HH:mm" (24 h). */
  readonly value = model.required<string>();
  readonly label = input('');
  readonly hoursLabel = input('h');
  readonly minutesLabel = input('min');

  protected readonly hours = HOURS;
  private readonly normalized = computed(() => normalizeHHmm(this.value()) ?? '00:00');
  protected readonly hour = computed(() => this.normalized().slice(0, 2));
  protected readonly minute = computed(() => this.normalized().slice(3, 5));
  /** Pas de 5 min, en conservant une valeur existante hors pas (ex. 18:12). */
  protected readonly minutes = computed(() =>
    MINUTES.includes(this.minute()) ? MINUTES : [...MINUTES, this.minute()].sort(),
  );

  protected set(hour: string, minute: string): void {
    this.value.set(`${hour}:${minute}`);
  }
}
