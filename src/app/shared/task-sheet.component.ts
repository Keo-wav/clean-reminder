import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { I18n } from '../core/i18n.service';
import { DURATIONS, FREQUENCIES, ROOMS, Task, TaskDuration, TaskFrequency } from '../core/models';
import { TaskStore } from '../core/task-store.service';

/** Tiroir bas pour créer (task = null) ou modifier une tâche. */
@Component({
  selector: 'tp-task-sheet',
  imports: [FormsModule],
  host: { '(document:keydown.escape)': 'closed.emit()' },
  template: `
    <div class="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm tp-fade" (click)="closed.emit()" aria-hidden="true"></div>
    <section class="fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[92dvh] max-w-md overflow-y-auto rounded-t-3xl border-t border-white/10 bg-zinc-900 px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-3 shadow-2xl tp-sheet"
      role="dialog" aria-modal="true" [attr.aria-label]="heading()">
      <div class="mx-auto mb-4 h-1.5 w-10 rounded-full bg-white/15" aria-hidden="true"></div>
      <h2 class="text-xl font-semibold">{{ heading() }}</h2>

      <form class="mt-5 space-y-5" (ngSubmit)="save()">
        <label class="block">
          <span class="text-xs text-zinc-500">{{ t().tasks.titleLabel }}</span>
          <input name="title" class="tp-input mt-1.5 w-full" maxlength="120" required
            [placeholder]="t().tasks.titlePlaceholder" [(ngModel)]="title" />
        </label>

        <div>
          <p class="mb-1.5 text-xs text-zinc-500">{{ t().tasks.duration }}</p>
          <div class="grid grid-cols-3 gap-1.5">
            @for (d of durations; track d) {
              <button type="button" class="tp-chip" [class.tp-chip-on]="duration() === d" (click)="duration.set(d)">{{ t().common.min(d) }}</button>
            }
          </div>
        </div>

        <div>
          <p class="mb-1.5 text-xs text-zinc-500">{{ t().tasks.frequency }}</p>
          <div class="grid grid-cols-4 gap-1.5">
            @for (f of frequencies; track f) {
              <button type="button" class="tp-chip" [class.tp-chip-on]="frequency() === f" (click)="frequency.set(f)">{{ t().tasks.days(f) }}</button>
            }
          </div>
          <p class="mt-1.5 text-xs text-zinc-500">{{ i18n.frequency(frequency()) }}</p>
        </div>

        <div>
          <p class="mb-1.5 text-xs text-zinc-500">{{ t().tasks.room }}</p>
          <div class="flex flex-wrap gap-1.5">
            <button type="button" class="tp-chip" [class.tp-chip-on]="!room()" (click)="room.set('')">{{ t().common.noRoom }}</button>
            @for (r of rooms; track r) {
              <button type="button" class="tp-chip" [class.tp-chip-on]="room() === r" (click)="room.set(r)">{{ i18n.room(r) }}</button>
            }
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3 pt-2">
          <button type="button" class="tp-btn-ghost" (click)="closed.emit()">{{ t().common.cancel }}</button>
          <button type="submit" class="tp-btn-primary" [disabled]="!title().trim() || busy()">
            {{ busy() ? t().common.saving : task() ? t().common.save : t().tasks.create }}
          </button>
        </div>
      </form>
    </section>
  `,
})
export class TaskSheetComponent {
  protected readonly i18n = inject(I18n);
  private readonly store = inject(TaskStore);

  /** null = nouvelle tâche. */
  readonly task = input<Task | null>(null);
  readonly closed = output<void>();
  readonly saved = output<string>();

  protected readonly t = this.i18n.t;
  protected readonly durations = DURATIONS;
  protected readonly frequencies = FREQUENCIES;
  protected readonly rooms = ROOMS;

  protected readonly title = linkedSignal(() => this.task()?.title ?? '');
  protected readonly duration = linkedSignal<TaskDuration>(() => this.task()?.durationMinutes ?? 5);
  protected readonly frequency = linkedSignal<TaskFrequency>(() => this.task()?.frequencyDays ?? 30);
  protected readonly room = linkedSignal(() => this.task()?.room ?? '');
  protected readonly busy = signal(false);
  protected readonly heading = computed(() => (this.task() ? this.t().tasks.editTitle : this.t().tasks.newTitle));

  async save(): Promise<void> {
    const title = this.title().trim();
    if (!title || this.busy()) return;
    this.busy.set(true);
    const values = {
      title,
      durationMinutes: this.duration(),
      frequencyDays: this.frequency(),
      ...(this.room() ? { room: this.room() } : {}),
    };
    try {
      const existing = this.task();
      if (existing) await this.store.updateTask(existing.id, values);
      else await this.store.addTasks([values]);
      this.saved.emit(title);
      this.closed.emit();
    } finally {
      this.busy.set(false);
    }
  }
}
