import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { I18n } from '../../core/i18n.service';
import { DURATIONS, Task } from '../../core/models';
import { isSnoozed, PriorityService } from '../../core/priority.service';
import { RoomStore } from '../../core/room-store.service';
import { TaskStore } from '../../core/task-store.service';
import { TaskSheetComponent } from '../../shared/task-sheet.component';

type GroupBy = 'room' | 'duration' | 'alpha';
const NO_ROOM = '__none__';
const DELETE_CONFIRM_MS = 3000;

@Component({
  selector: 'tp-tasks',
  imports: [TaskSheetComponent],
  template: `
    <header class="px-6 pt-[max(1.75rem,env(safe-area-inset-top))]">
      <div class="flex items-end justify-between">
        <h1 class="text-2xl font-semibold tracking-tight">{{ t().tasks.title }}</h1>
        <span class="text-sm text-muted">{{ t().tasks.activeCount(store.activeTasks().length, store.tasks().length) }}</span>
      </div>
      <div class="mt-4 flex items-center gap-2">
        <div class="flex rounded-full bg-soft p-1 text-sm" role="tablist" [attr.aria-label]="t().tasks.groupBy">
          <button role="tab" class="rounded-full px-3 py-1.5" [class.tp-seg-on]="groupBy() === 'room'" [class.text-muted]="groupBy() !== 'room'"
            [attr.aria-selected]="groupBy() === 'room'" (click)="groupBy.set('room')">{{ t().tasks.byRoom }}</button>
          <button role="tab" class="rounded-full px-3 py-1.5" [class.tp-seg-on]="groupBy() === 'duration'" [class.text-muted]="groupBy() !== 'duration'"
            [attr.aria-selected]="groupBy() === 'duration'" (click)="groupBy.set('duration')">{{ t().tasks.byDuration }}</button>
          <button role="tab" class="rounded-full px-3 py-1.5" [class.tp-seg-on]="groupBy() === 'alpha'" [class.text-muted]="groupBy() !== 'alpha'"
            [attr.aria-selected]="groupBy() === 'alpha'" (click)="groupBy.set('alpha')">{{ t().tasks.byName }}</button>
        </div>
        <button class="tp-btn-primary ml-auto px-4 py-2 text-sm" (click)="openNew()">{{ t().tasks.add }}</button>
      </div>
    </header>

    <section class="px-6 pb-8">
      @for (group of groups(); track group.key) {
        @if (group.label) {
          <h2 class="mb-2 mt-7 text-xs font-semibold uppercase tracking-wider text-muted">{{ group.label }}</h2>
        } @else {
          <div class="mt-6"></div>
        }
        <ul class="space-y-2.5">
          @for (task of group.tasks; track task.id) {
            @let title = i18n.taskTitle(task.title);
            <li class="tp-task-card" [class.tp-task-off]="!task.isActive">
              <div class="flex items-start gap-3">
                <button class="tp-done-btn mt-0.5" (click)="store.markDone(task.id)" [disabled]="!task.isActive"
                  [attr.aria-label]="t().tasks.markDone(title)">✓</button>
                <div class="min-w-0 flex-1">
                  <p class="text-[15px] leading-snug" [class]="task.isActive ? 'text-ink' : 'text-muted'">{{ title }}</p>
                  <p class="mt-0.5 text-xs" [class]="isLate(task) ? 'text-terra-ink' : 'text-muted'">
                    {{ i18n.lastDone(task.lastCompletedAt) }} · {{ i18n.frequency(task.frequencyDays) }}
                    @if (groupBy() !== 'room' && task.room) { · {{ i18n.room(task.room) }} }
                    @if (isSnoozed(task)) { · {{ t().tasks.snoozed }} }
                  </p>
                </div>
                <div class="flex shrink-0 items-center gap-1.5">
                  <span class="tp-duration">{{ t().common.min(task.durationMinutes) }}</span>
                  <span class="tp-badge">{{ t().common.points(task.effortPoints) }}</span>
                </div>
              </div>

              <div class="mt-3 flex items-center gap-2 border-t border-line pt-3">
                <label class="flex items-center gap-2 text-xs text-muted">
                  <span class="tp-switch">
                    <input type="checkbox" [checked]="task.isActive" (change)="store.setActive(task.id, !task.isActive)"
                      [attr.aria-label]="t().tasks.toggle(title)" />
                    <span></span>
                  </span>
                  {{ t().tasks.active }}
                </label>
                <div class="ml-auto flex items-center gap-1.5">
                  <button class="tp-action-btn" (click)="openEdit(task)" [attr.aria-label]="t().tasks.editAria(title)">
                    <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
                    </svg>
                    <span>{{ t().common.edit }}</span>
                  </button>
                  <button class="tp-action-btn" [class.tp-action-danger]="pendingDelete() === task.id"
                    (click)="requestDelete(task)" [attr.aria-label]="t().tasks.deleteAria(title)">
                    <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
                    </svg>
                    <span>{{ pendingDelete() === task.id ? t().common.confirmDelete : t().common.delete }}</span>
                  </button>
                </div>
              </div>
            </li>
          }
        </ul>
      } @empty {
        <p class="mt-10 text-center text-muted">{{ t().tasks.empty }}</p>
      }
    </section>

    @if (toast()) {
      <p class="tp-toast"
        role="status">{{ toast() }}</p>
    }

    @if (sheet(); as s) {
      <tp-task-sheet [task]="s.task" (closed)="sheet.set(null)" (saved)="flash(t().tasks.saved)" />
    }
  `,
})
export class TasksComponent {
  protected readonly store = inject(TaskStore);
  protected readonly i18n = inject(I18n);
  private readonly priority = inject(PriorityService);
  private readonly rooms = inject(RoomStore);

  protected readonly t = this.i18n.t;
  protected readonly groupBy = signal<GroupBy>('room');
  /** Tâche en cours d'édition ({ task: null } = création). */
  protected readonly sheet = signal<{ task: Task | null } | null>(null);
  /** Suppression en 2 taps : 1er tap arme le bouton 3 s, 2e tap supprime. */
  protected readonly pendingDelete = signal<string | null>(null);
  protected readonly toast = signal('');
  private deleteTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.deleteTimer));
  }

  protected readonly groups = computed(() => {
    const by = this.groupBy();
    const lang = this.i18n.lang(); // libellés à recalculer lors du switch FR/EN
    if (by === 'alpha') {
      // Une seule liste sans titre, dans l'ordre alphabétique des titres affichés (langue courante).
      const named = this.store.tasks().map((task) => ({ task, title: this.i18n.taskTitle(task.title) }));
      named.sort((a, b) => a.title.localeCompare(b.title, lang, { sensitivity: 'base' }));
      return named.length ? [{ key: 'alpha', label: '', tasks: named.map((n) => n.task) }] : [];
    }
    const map = new Map<string, Task[]>();
    const sorted = [...this.store.tasks()].sort(
      (a, b) => Number(b.isActive) - Number(a.isActive) || this.priority.score(b) - this.priority.score(a),
    );
    for (const task of sorted) {
      const key = by === 'room' ? (task.room ?? NO_ROOM) : String(task.durationMinutes);
      map.set(key, [...(map.get(key) ?? []), task]);
    }
    // Pièces dans l'ordre du foyer ; une pièce absente de la liste passe après, « Sans pièce » en dernier.
    const order: string[] = by === 'room' ? [...this.rooms.rooms()] : DURATIONS.map(String);
    return [...map.entries()]
      .sort(([a], [b]) => Number(a === NO_ROOM) - Number(b === NO_ROOM) || rank(order, a) - rank(order, b) || a.localeCompare(b))
      .map(([key, tasks]) => ({
        key,
        tasks,
        label:
          by === 'room'
            ? this.i18n.room(key === NO_ROOM ? null : key)
            : this.t().tasks.minutesGroup(Number(key)),
      }));
  });

  protected isLate(task: Task): boolean {
    return task.isActive && this.priority.score(task) >= 1;
  }

  protected isSnoozed(task: Task): boolean {
    return isSnoozed(task, new Date());
  }

  openNew(): void {
    this.sheet.set({ task: null });
  }

  openEdit(task: Task): void {
    this.pendingDelete.set(null);
    this.sheet.set({ task });
  }

  async requestDelete(task: Task): Promise<void> {
    clearTimeout(this.deleteTimer);
    if (this.pendingDelete() !== task.id) {
      this.pendingDelete.set(task.id);
      this.deleteTimer = setTimeout(() => this.pendingDelete.set(null), DELETE_CONFIRM_MS);
      return;
    }
    this.pendingDelete.set(null);
    await this.store.remove(task.id);
    this.flash(this.t().tasks.deleted(this.i18n.taskTitle(task.title)));
  }

  protected flash(message: string): void {
    this.toast.set(message);
    setTimeout(() => this.toast() === message && this.toast.set(''), 2200);
  }
}

function rank(order: readonly string[], key: string): number {
  const i = order.indexOf(key);
  return i === -1 ? order.length : i;
}
