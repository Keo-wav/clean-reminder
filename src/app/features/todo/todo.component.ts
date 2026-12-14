import { Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HouseholdService } from '../../core/household.service';
import { isSnoozed, PriorityService } from '../../core/priority.service';
import { activeSlot, nextSlot, WEEKDAY_SHORT } from '../../core/slots';
import { TaskStore } from '../../core/task-store.service';
import { formatTime, frequencyLabel, lastDoneLabel } from '../../core/time';

@Component({
  selector: 'tp-todo',
  imports: [RouterLink],
  template: `
    <header class="flex items-center justify-between px-6 pt-[max(1.75rem,env(safe-area-inset-top))]">
      <div>
        <p class="text-sm text-zinc-500">{{ greeting() }}</p>
        <h1 class="text-2xl font-semibold tracking-tight">À faire</h1>
      </div>
      <span class="rounded-full px-3 py-1 text-xs font-medium"
        [class]="slotStatus().active ? 'bg-emerald-400/15 text-emerald-300' : 'bg-white/5 text-zinc-400'">
        {{ slotStatus().label }}
      </span>
    </header>

    <section class="px-6 pt-8">
      @if (current(); as s) {
        <article class="tp-card relative overflow-hidden" [class.tp-pop]="animate()">
          <div class="tp-glow" aria-hidden="true"></div>
          <div class="flex items-center gap-2 text-sm">
            <span class="tp-duration">{{ s.task.durationMinutes }} min</span>
            @if (s.task.room) { <span class="text-zinc-400">{{ s.task.room }}</span> }
          </div>
          <h2 class="mt-5 text-[1.75rem] font-semibold leading-tight text-zinc-50">{{ s.task.title }}</h2>
          <p class="mt-3 text-sm text-zinc-400">{{ doneLabel(s.task.lastCompletedAt) }} · {{ freq(s.task.frequencyDays) }}</p>
          <div class="mt-5 h-1.5 overflow-hidden rounded-full bg-white/5" role="meter" aria-label="Urgence"
            [attr.aria-valuenow]="s.score" aria-valuemin="0" aria-valuemax="1.5">
            <div class="h-full rounded-full bg-gradient-to-r from-emerald-400 to-amber-300 transition-all"
              [style.width.%]="urgencyPct(s.score)"></div>
          </div>
          <p class="mt-2 text-xs text-zinc-500">{{ urgencyLabel(s.score) }}</p>
        </article>

        <div class="mt-6 space-y-3">
          <button class="tp-btn-primary w-full py-5 text-lg" (click)="done(s.task.id)">✓ C'est fait !</button>
          <div class="grid grid-cols-2 gap-3">
            <button class="tp-btn-ghost py-5" (click)="later(s.task.id)">⏱ Plus tard</button>
            <button class="tp-btn-ghost py-5" [disabled]="poolSize() < 2" (click)="other(s.task.id)">↻ Autre tâche</button>
          </div>
        </div>
      } @else {
        <div class="tp-card text-center">
          <p class="text-5xl">✨</p>
          <h2 class="mt-4 text-xl font-semibold">Rien à faire pour l'instant</h2>
          <p class="mt-2 text-sm text-zinc-400">
            @if (store.activeTasks().length === 0) {
              Aucune tâche active.
            } @else {
              Toutes les tâches sont reportées. Profite !
            }
          </p>
          <a routerLink="/tasks" class="tp-btn-ghost mt-6 inline-block">Gérer les tâches</a>
        </div>
      }

      @if (toast()) {
        <p class="fixed inset-x-6 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-30 mx-auto max-w-sm rounded-2xl bg-zinc-800 px-4 py-3 text-center text-sm text-zinc-100 shadow-xl"
          role="status">{{ toast() }}</p>
      }
    </section>
  `,
})
export class TodoComponent {
  protected readonly store = inject(TaskStore);
  private readonly priority = inject(PriorityService);
  private readonly household = inject(HouseholdService);

  /** ?task=<id> (ouverture depuis une notification). */
  readonly task = input<string>();

  private readonly now = signal(new Date());
  private readonly currentId = signal<string | null>(null);
  private readonly skipped = signal<ReadonlySet<string>>(new Set());
  protected readonly toast = signal('');
  protected readonly animate = signal(false);

  protected readonly doneLabel = lastDoneLabel;
  protected readonly freq = frequencyLabel;

  protected readonly current = computed(() => {
    const id = this.currentId();
    const task = this.store.tasks().find((t) => t.id === id);
    if (!task || !task.isActive || isSnoozed(task, this.now())) return null;
    return { task, score: this.priority.score(task, this.now()) };
  });

  protected readonly poolSize = computed(() => this.priority.rank(this.store.tasks(), this.now()).length);

  protected readonly slotStatus = computed(() => {
    const slots = this.household.profile()?.slots ?? [];
    const now = this.now();
    const active = activeSlot(slots, now);
    if (active) return { active: true, label: `Créneau creux · jusqu'à ${active.end}` };
    const next = nextSlot(slots, now);
    if (!next) return { active: false, label: 'Aucun créneau' };
    const sameDay = next.at.toDateString() === now.toDateString();
    return { active: false, label: `Prochain : ${sameDay ? '' : WEEKDAY_SHORT[next.at.getDay()] + ' '}${formatTime(next.at)}` };
  });

  protected readonly greeting = computed(() => {
    const name = this.household.profile()?.displayName;
    const h = this.now().getHours();
    const hello = h < 18 ? 'Bonjour' : 'Bonsoir';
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
    this.flash('Bravo ! Une de moins 🎉');
    this.skipped.set(new Set());
    await this.store.markDone(id);
    this.reroll(id);
  }

  async later(id: string): Promise<void> {
    this.flash('Reportée de 2 h');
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
    if (score >= 1.2) return 'À faire en priorité';
    if (score >= 1) return 'C’est le moment';
    if (score >= 0.6) return 'Bientôt';
    return 'Pas urgent, mais rapide';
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
