import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DURATIONS, FREQUENCIES, ROOMS, Task, TaskDuration, TaskFrequency } from '../../core/models';
import { PriorityService } from '../../core/priority.service';
import { TaskStore } from '../../core/task-store.service';
import { frequencyLabel, lastDoneLabel } from '../../core/time';

type GroupBy = 'room' | 'duration';

@Component({
  selector: 'tp-tasks',
  imports: [FormsModule],
  template: `
    <header class="px-6 pt-[max(1.75rem,env(safe-area-inset-top))]">
      <div class="flex items-end justify-between">
        <h1 class="text-2xl font-semibold tracking-tight">Toutes les tâches</h1>
        <span class="text-sm text-zinc-500">{{ store.activeTasks().length }}/{{ store.tasks().length }} actives</span>
      </div>
      <div class="mt-4 flex items-center gap-2">
        <div class="flex rounded-xl bg-white/5 p-1 text-sm" role="tablist" aria-label="Grouper par">
          <button role="tab" class="rounded-lg px-3 py-1.5" [class.tp-seg-on]="groupBy() === 'room'" (click)="groupBy.set('room')">Pièce</button>
          <button role="tab" class="rounded-lg px-3 py-1.5" [class.tp-seg-on]="groupBy() === 'duration'" (click)="groupBy.set('duration')">Durée</button>
        </div>
        <button class="tp-btn-primary ml-auto px-4 py-2 text-sm" (click)="adding.set(!adding())">
          {{ adding() ? 'Fermer' : '＋ Ajouter' }}
        </button>
      </div>
    </header>

    @if (adding()) {
      <form class="mx-6 mt-4 space-y-3 rounded-2xl border border-white/5 bg-white/[0.03] p-4" (ngSubmit)="add()">
        <input name="title" class="tp-input w-full" placeholder="Ex : Nettoyer la grille du four" maxlength="120"
          [(ngModel)]="title" required />
        <div>
          <p class="mb-1.5 text-xs text-zinc-500">Durée</p>
          <div class="flex gap-1.5">
            @for (d of durations; track d) {
              <button type="button" class="tp-chip flex-1" [class.tp-chip-on]="duration() === d" (click)="duration.set(d)">{{ d }} min</button>
            }
          </div>
        </div>
        <div>
          <p class="mb-1.5 text-xs text-zinc-500">Fréquence</p>
          <div class="grid grid-cols-4 gap-1.5">
            @for (f of frequencies; track f) {
              <button type="button" class="tp-chip" [class.tp-chip-on]="frequency() === f" (click)="frequency.set(f)">{{ f }} j</button>
            }
          </div>
        </div>
        <select name="room" class="tp-input w-full" [(ngModel)]="room">
          <option value="">Sans pièce</option>
          @for (r of rooms; track r) { <option [value]="r">{{ r }}</option> }
        </select>
        <button class="tp-btn-primary w-full" type="submit" [disabled]="!title().trim()">Ajouter la tâche</button>
      </form>
    }

    <section class="px-6 pb-8">
      @for (group of groups(); track group.label) {
        <h2 class="mb-2 mt-7 text-xs font-semibold uppercase tracking-wider text-zinc-500">{{ group.label }}</h2>
        <ul class="divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/5 bg-white/[0.03]">
          @for (t of group.tasks; track t.id) {
            <li class="flex items-center gap-3 px-4 py-3.5" [class.opacity-45]="!t.isActive">
              <button class="tp-done-btn" (click)="store.markDone(t.id)" [disabled]="!t.isActive"
                [attr.aria-label]="'Marquer « ' + t.title + ' » comme faite'">✓</button>
              <div class="min-w-0 flex-1">
                <p class="truncate text-[15px] text-zinc-100">{{ t.title }}</p>
                <p class="text-xs" [class]="isLate(t) ? 'text-amber-300/90' : 'text-zinc-500'">
                  {{ doneLabel(t.lastCompletedAt) }} · {{ groupBy() === 'room' ? t.durationMinutes + ' min' : (t.room ?? 'Sans pièce') }}
                  @if (t.snoozedUntil && isSnoozed(t)) { · reportée }
                </p>
              </div>
              <label class="tp-switch" [attr.aria-label]="(t.isActive ? 'Désactiver ' : 'Activer ') + t.title">
                <input type="checkbox" [checked]="t.isActive" (change)="store.setActive(t.id, !t.isActive)" />
                <span></span>
              </label>
              <button class="tp-icon-btn" (click)="remove(t)" [attr.aria-label]="'Supprimer ' + t.title">✕</button>
            </li>
          }
        </ul>
      } @empty {
        <p class="mt-10 text-center text-zinc-500">Aucune tâche. Ajoute ta première micro-tâche !</p>
      }
    </section>
  `,
})
export class TasksComponent {
  protected readonly store = inject(TaskStore);
  private readonly priority = inject(PriorityService);

  protected readonly groupBy = signal<GroupBy>('room');
  protected readonly adding = signal(false);
  protected readonly title = signal('');
  protected readonly duration = signal<TaskDuration>(5);
  protected readonly frequency = signal<TaskFrequency>(30);
  protected readonly room = signal('');

  protected readonly durations = DURATIONS;
  protected readonly frequencies = FREQUENCIES;
  protected readonly rooms = ROOMS;
  protected readonly doneLabel = lastDoneLabel;
  protected readonly freqLabel = frequencyLabel;

  protected readonly groups = computed(() => {
    const by = this.groupBy();
    const map = new Map<string, Task[]>();
    const sorted = [...this.store.tasks()].sort(
      (a, b) => Number(b.isActive) - Number(a.isActive) || this.priority.score(b) - this.priority.score(a),
    );
    for (const t of sorted) {
      const key = by === 'room' ? (t.room ?? 'Sans pièce') : `${t.durationMinutes} minutes`;
      map.set(key, [...(map.get(key) ?? []), t]);
    }
    const order = by === 'room' ? [...ROOMS, 'Sans pièce'] : DURATIONS.map((d) => `${d} minutes`);
    return [...map.entries()]
      .sort(([a], [b]) => rank(order, a) - rank(order, b) || a.localeCompare(b))
      .map(([label, tasks]) => ({ label, tasks }));
  });

  protected isLate(t: Task): boolean {
    return t.isActive && this.priority.score(t) >= 1;
  }

  protected isSnoozed(t: Task): boolean {
    return t.snoozedUntil !== null && new Date(t.snoozedUntil) > new Date();
  }

  async add(): Promise<void> {
    const title = this.title().trim();
    if (!title) return;
    const room = this.room();
    await this.store.addTasks([
      { title, durationMinutes: this.duration(), frequencyDays: this.frequency(), ...(room ? { room } : {}) },
    ]);
    this.title.set('');
    this.adding.set(false);
  }

  async remove(t: Task): Promise<void> {
    if (confirm(`Supprimer « ${t.title} » ?`)) await this.store.remove(t.id);
  }
}

function rank(order: readonly string[], key: string): number {
  const i = order.indexOf(key);
  return i === -1 ? order.length : i;
}
