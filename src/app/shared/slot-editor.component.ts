import { Component, model } from '@angular/core';
import { TimeSlot, Weekday } from '../core/models';
import { ALL_DAYS, describeDays, isValidSlot, newSlot, WEEK, WEEKDAY_SHORT, WEEKEND } from '../core/slots';

@Component({
  selector: 'tp-slot-editor',
  template: `
    <div class="space-y-3">
      @for (slot of slots(); track slot.id) {
        <div class="rounded-2xl border border-white/5 bg-white/[0.03] p-4" [class.border-rose-500/40]="!valid(slot)">
          <div class="flex items-center gap-3">
            <input type="time" class="tp-input w-full" [value]="slot.start"
              (change)="update(slot.id, { start: $any($event.target).value })" aria-label="Début" />
            <span class="text-zinc-500">→</span>
            <input type="time" class="tp-input w-full" [value]="slot.end"
              (change)="update(slot.id, { end: $any($event.target).value })" aria-label="Fin" />
            <button type="button" class="tp-icon-btn shrink-0" (click)="remove(slot.id)" aria-label="Supprimer le créneau">✕</button>
          </div>
          <div class="mt-3 flex flex-wrap gap-1.5">
            @for (preset of presets; track preset.label) {
              <button type="button" class="tp-chip" [class.tp-chip-on]="label(slot.days) === preset.label"
                (click)="update(slot.id, { days: preset.days })">{{ preset.label }}</button>
            }
          </div>
          <div class="mt-2 grid grid-cols-7 gap-1">
            @for (d of allDays; track d) {
              <button type="button" class="rounded-lg py-1.5 text-xs font-medium transition"
                [class]="slot.days.includes(d) ? 'bg-emerald-400/15 text-emerald-300' : 'bg-white/[0.03] text-zinc-500'"
                (click)="toggleDay(slot, d)">{{ short[d] }}</button>
            }
          </div>
          @if (!valid(slot)) {
            <p class="mt-2 text-xs text-rose-400">Choisis au moins un jour et une fin après le début.</p>
          }
        </div>
      } @empty {
        <p class="rounded-2xl border border-dashed border-white/10 p-4 text-center text-sm text-zinc-500">
          Aucun créneau : tu ne recevras pas de rappel.
        </p>
      }
      <button type="button" class="tp-btn-ghost w-full" (click)="add()">＋ Ajouter un créneau</button>
    </div>
  `,
})
export class SlotEditorComponent {
  readonly slots = model.required<TimeSlot[]>();

  protected readonly allDays = ALL_DAYS;
  protected readonly short = WEEKDAY_SHORT;
  protected readonly presets: { label: string; days: Weekday[] }[] = [
    { label: 'Semaine', days: WEEK },
    { label: 'Week-end', days: WEEKEND },
    { label: 'Tous les jours', days: ALL_DAYS },
  ];
  protected readonly label = describeDays;
  protected readonly valid = isValidSlot;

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
