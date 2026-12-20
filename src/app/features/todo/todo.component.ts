import { Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HouseholdService } from '../../core/household.service';
import { I18n } from '../../core/i18n.service';
import { isSnoozed, PriorityService } from '../../core/priority.service';
import { Weekday } from '../../core/models';
import { activeSlot, formatHHmm, nextSlot } from '../../core/slots';
import { TaskStore } from '../../core/task-store.service';

@Component({
  selector: 'tp-todo',
  imports: [RouterLink],
  template: `
    <header class="flex items-center justify-between px-6 pt-[max(1.75rem,env(safe-area-inset-top))]">
      <div>
        <p class="text-sm text-muted">{{ greeting() }}</p>
        <h1 class="text-2xl font-semibold tracking-tight">{{ t().todo.title }}</h1>
      </div>
      <span class="rounded-full px-3 py-1 text-xs font-medium"
        [class]="slotStatus().active ? 'bg-calm text-calm-ink' : 'bg-soft text-muted'">
        {{ slotStatus().label }}
      </span>
    </header>

    <section class="px-6 pt-8">
      @if (current(); as s) {
        <article class="tp-card relative overflow-hidden" [class.tp-pop]="animate()">
          <div class="tp-glow" aria-hidden="true"></div>
          <div class="flex items-center gap-2 text-sm">
            <span class="tp-duration">{{ t().common.min(s.task.durationMinutes) }}</span>
            @if (s.task.room) { <span class="tp-badge">{{ i18n.room(s.task.room) }}</span> }
            @if (s.bonus) {
              <span class="tp-bonus ml-auto" [attr.aria-label]="t().todo.bonus" [title]="t().todo.bonus">⚡ +1</span>
            }
          </div>
          <h2 class="mt-5 text-[1.75rem] font-semibold leading-tight text-ink">{{ i18n.taskTitle(s.task.title) }}</h2>
          <p class="mt-3 text-sm text-muted">{{ i18n.lastDone(s.task.lastCompletedAt) }} · {{ i18n.frequency(s.task.frequencyDays) }}</p>
          <div class="mt-5 h-1.5 overflow-hidden rounded-full bg-soft" role="meter" [attr.aria-label]="t().todo.urgency"
            [attr.aria-valuenow]="s.score" aria-valuemin="0" aria-valuemax="1.5">
            <div class="h-full rounded-full bg-gradient-to-r from-sage to-terra transition-all"
              [style.width.%]="urgencyPct(s.score)"></div>
          </div>
          <p class="mt-2 text-xs text-muted">{{ urgencyLabel(s.score) }}</p>
        </article>

        <div class="mt-6 space-y-3">
          <button class="tp-btn-primary w-full py-5 text-lg" (click)="done(s.task.id)">{{ t().todo.done }}</button>
          <div class="grid grid-cols-2 gap-3">
            <button class="tp-btn-calm py-5" (click)="later(s.task.id)">{{ t().todo.later }}</button>
            <button class="tp-btn-ghost py-5" [disabled]="poolSize() < 2" (click)="other(s.task.id)">{{ t().todo.other }}</button>
          </div>
        </div>
      } @else {
        <div class="tp-card text-center">
          <p class="text-5xl">✨</p>
          <h2 class="mt-4 text-xl font-semibold">{{ t().todo.emptyTitle }}</h2>
          <p class="mt-2 text-sm text-muted">
            @if (store.activeTasks().length === 0) {
              {{ t().todo.noActive }}
            } @else {
              {{ t().todo.allSnoozed }}
            }
          </p>
          <a routerLink="/tasks" class="tp-btn-ghost mt-6 inline-block">{{ t().todo.manage }}</a>
        </div>
      }

      @if (toast()) {
        <p class="tp-toast"
          role="status">{{ toast() }}</p>
      }
    </section>
  `,
})
export class TodoComponent {
  protected readonly store = inject(TaskStore);
  private readonly priority = inject(PriorityService);
  private readonly household = inject(HouseholdService);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  /** ?task=<id> (ouverture depuis une notification). */
  readonly task = input<string>();

  private readonly now = signal(new Date());
  private readonly currentId = signal<string | null>(null);
  private readonly skipped = signal<ReadonlySet<string>>(new Set());
  protected readonly toast = signal('');
  protected readonly animate = signal(false);


  protected readonly current = computed(() => {
    const id = this.currentId();
    const task = this.store.tasks().find((t) => t.id === id);
    if (!task || !task.isActive || isSnoozed(task, this.now())) return null;
    return {
      task,
      score: this.priority.score(task, this.now()),
      bonus: this.store.completionPoints(task, this.now()).bonus > 0,
    };
  });

  protected readonly poolSize = computed(() => this.priority.rank(this.store.tasks(), this.now()).length);

  protected readonly slotStatus = computed(() => {
    const slots = this.household.profile()?.slots ?? [];
    const now = this.now();
    const active = activeSlot(slots, now);
    const t = this.t().todo;
    if (active) return { active: true, label: t.inSlot(active.end) };
    const next = nextSlot(slots, now);
    if (!next) return { active: false, label: t.noSlot };
    const sameDay = next.at.toDateString() === now.toDateString();
    const day = sameDay ? '' : `${this.i18n.weekday(next.at.getDay() as Weekday)} `;
    return { active: false, label: t.next(day + formatHHmm(next.at)) };
  });

  protected readonly greeting = computed(() => {
    const name = this.household.profile()?.displayName;
    const h = this.now().getHours();
    const hello = h < 18 ? this.t().todo.hello : this.t().todo.evening;
    return name ? `${hello} ${name}` : hello;
  });

  constructor() {
    const timer = setInterval(() => this.now.set(new Date()), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));

    // Choisit une suggestion quand il n'y en a pas (ou plus) de valide.
    effect(() => {
      const requested = this.task();
      const hasCurrent = this.current() !== null;
      this.store.tasks();
      untracked(() => {
        if (requested && this.currentId() !== requested && this.store.tasks().some((t) => t.id === requested)) {
          this.currentId.set(requested);
        } else if (!hasCurrent) {
          this.reroll();
        }
      });
    });
  }

  async done(id: string): Promise<void> {
    // Feedback immédiat : mêmes points que ceux que markDone va enregistrer.
    const task = this.store.tasks().find((t) => t.id === id);
    if (task) {
      const { base, bonus } = this.store.completionPoints(task, new Date());
      this.flash(this.t().todo.toastDone(this.t().common.points(base + bonus), bonus > 0));
    }
    this.skipped.set(new Set());
    await this.store.markDone(id);
    this.reroll(id);
  }

  async later(id: string): Promise<void> {
    this.flash(this.t().todo.toastLater);
    await this.store.snooze(id);
    this.reroll(id);
  }

  other(id: string): void {
    this.skipped.update((s) => new Set([...s, id]));
    this.reroll(id);
  }

  protected urgencyPct(score: number): number {
    return Math.min(100, Math.round((score / 1.5) * 100));
  }

  protected urgencyLabel(score: number): string {
    const t = this.t().todo;
    if (score >= 1.2) return t.urgent;
    if (score >= 1) return t.due;
    if (score >= 0.6) return t.soon;
    return t.notUrgent;
  }

  private reroll(avoid?: string): void {
    const now = new Date();
    this.now.set(now);
    const exclude = new Set(this.skipped());
    if (avoid) exclude.add(avoid);
    let pick = this.priority.pick(this.store.tasks(), exclude, now);
    if (!pick && this.skipped().size > 0) {
      // On a fait le tour : on repart de zéro (sauf la tâche courante).
      this.skipped.set(new Set());
      pick = this.priority.pick(this.store.tasks(), new Set(avoid ? [avoid] : []), now);
    }
    this.currentId.set(pick?.task.id ?? null);
    this.animate.set(false);
    queueMicrotask(() => this.animate.set(true));
  }

  private flash(message: string): void {
    this.toast.set(message);
    setTimeout(() => this.toast() === message && this.toast.set(''), 2200);
  }
}
