import { Component, inject, model } from '@angular/core';
import { I18n } from '../core/i18n.service';
import { TimeSlot, Weekday } from '../core/models';
import { ALL_DAYS, DAY_PRESETS, dayPreset, formatRange, isValidSlot, newSlot, WEEK } from '../core/slots';
import { TimeSelectComponent } from './time-select.component';

@Component({
  selector: 'tp-slot-editor',
  imports: [TimeSelectComponent],
  template: `
    <div class="space-y-3">
      @for (slot of slots(); track slot.id) {
        <div class="rounded-2xl border bg-white/[0.03] p-4"
          [class]="valid(slot) ? 'border-white/5' : 'border-rose-500/40'">
          <div class="mb-3 flex items-center justify-between">
            <p class="font-mono text-sm tabular-nums text-zinc-300">
              {{ range(slot) }} <span class="font-sans text-zinc-500">· {{ i18n.days(slot.days) }}</span>
            </p>
            <button type="button" class="tp-icon-btn -mr-2" (click)="remove(slot.id)" [attr.aria-label]="t().slots.remove">✕</button>
          </div>
          <div class="flex items-center gap-2">
            <tp-time-select class="flex-1" [value]="slot.start" (valueChange)="update(slot.id, { start: $event })"
              [label]="t().slots.start" [hoursLabel]="t().slots.hours" [minutesLabel]="t().slots.minutes" />
            <span class="text-zinc-500" aria-hidden="true">→</span>
            <tp-time-select class="flex-1" [value]="slot.end" (valueChange)="update(slot.id, { end: $event })"
              [label]="t().slots.end" [hoursLabel]="t().slots.hours" [minutesLabel]="t().slots.minutes" />
          </div>
          <div class="mt-3 flex flex-wrap gap-1.5">
            @for (preset of presets; track preset.key) {
              <button type="button" class="tp-chip" [class.tp-chip-on]="presetOf(slot.days) === preset.key"
                (click)="update(slot.id, { days: preset.days })">{{ t().slots[preset.key] }}</button>
            }
          </div>
          <div class="mt-2 grid grid-cols-7 gap-1">
            @for (d of allDays; track d) {
              <button type="button" class="rounded-lg py-1.5 text-xs font-medium transition"
                [class]="slot.days.includes(d) ? 'bg-emerald-400/15 text-emerald-300' : 'bg-white/[0.03] text-zinc-500'"
                [attr.aria-pressed]="slot.days.includes(d)" (click)="toggleDay(slot, d)">{{ i18n.weekday(d) }}</button>
            }
          </div>
          @if (!valid(slot)) {
            <p class="mt-2 text-xs text-rose-400">{{ t().slots.invalid }}</p>
          }
        </div>
      } @empty {
        <p class="rounded-2xl border border-dashed border-white/10 p-4 text-center text-sm text-zinc-500">{{ t().slots.empty }}</p>
      }
      <button type="button" class="tp-btn-ghost w-full" (click)="add()">{{ t().slots.add }}</button>
    </div>
  `,
})
export class SlotEditorComponent {
  protected readonly i18n = inject(I18n);
  readonly slots = model.required<TimeSlot[]>();

  protected readonly t = this.i18n.t;
  protected readonly allDays = ALL_DAYS;
  protected readonly presets = DAY_PRESETS;
  protected readonly presetOf = dayPreset;
  protected readonly valid = isValidSlot;
  protected readonly range = formatRange;

  add(): void {
    this.slots.update((s) => [...s, newSlot(WEEK, '18:15', '19:00')]);
  }

  remove(id: string): void {
    this.slots.update((s) => s.filter((x) => x.id !== id));
  }

  update(id: string, changes: Partial<TimeSlot>): void {
    this.slots.update((s) => s.map((x) => (x.id === id ? { ...x, ...changes, days: [...(changes.days ?? x.days)] } : x)));
  }

  toggleDay(slot: TimeSlot, day: Weekday): void {
    const days = slot.days.includes(day) ? slot.days.filter((d) => d !== day) : [...slot.days, day];
    this.update(slot.id, { days });
  }
}
