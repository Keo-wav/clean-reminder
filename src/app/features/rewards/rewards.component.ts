import { Component, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18n } from '../../core/i18n.service';
import { Completion, Weekday } from '../../core/models';
import { RewardsStore } from '../../core/rewards-store.service';
import { formatHHmm } from '../../core/slots';

const DELETE_CONFIRM_MS = 3000;

/** Onglet « Objectif » : jauge commune de la semaine, cadeau et historique. */
@Component({
  selector: 'tp-rewards',
  imports: [RouterLink],
  template: `
    <header class="px-6 pt-[max(1.75rem,env(safe-area-inset-top))]">
      <h1 class="text-2xl font-semibold tracking-tight">{{ t().rewards.title }}</h1>
    </header>

    <section class="space-y-6 px-6 pb-10 pt-6">
      @if (!rewards.enabled) {
        <p class="tp-note">{{ t().rewards.local }}</p>
      } @else {
        @let totals = rewards.totals();
        @let progress = rewards.progress();

        <!-- Jauge commune -->
        <div class="tp-card">
          <p class="text-4xl font-semibold tracking-tight text-ink">{{ t().rewards.progress(totals.total, rewards.goal()) }}</p>
          <div class="mt-4 h-2.5 overflow-hidden rounded-full bg-soft" role="meter" [attr.aria-label]="t().rewards.meter"
            [attr.aria-valuenow]="totals.total" aria-valuemin="0" [attr.aria-valuemax]="rewards.goal()">
            <div class="h-full rounded-full bg-gradient-to-r from-sage to-terra transition-all duration-500"
              [style.width.%]="progress.pct"></div>
          </div>
          <p class="mt-3 text-sm text-muted">
            {{ t().rewards.tasksDone(totals.count) }} · {{ t().rewards.breakdown(totals.base, totals.bonus) }}
          </p>
        </div>

        <!-- Cadeau -->
        @if (progress.reached) {
          <div class="rounded-3xl bg-calm p-5 text-calm-ink tp-pop" role="status">
            <p class="text-lg font-semibold">{{ t().rewards.reachedTitle }}</p>
            <p class="mt-1">{{ t().rewards.reached(rewards.rewardLabel()) }}</p>
          </div>
        } @else {
          <div class="rounded-3xl border border-line bg-surface p-5">
            <p class="text-xs uppercase tracking-wider text-muted">{{ t().rewards.rewardTitle }}</p>
            @if (rewards.rewardLabel(); as reward) {
              <p class="mt-1.5 text-lg font-semibold text-ink">🎁 {{ reward }}</p>
            } @else {
              <p class="mt-1.5 text-sm text-muted">{{ t().rewards.rewardEmpty }}</p>
              <a routerLink="/household" class="mt-2 inline-block text-sm font-medium text-calm-ink underline">{{ t().rewards.rewardLink }}</a>
            }
          </div>
        }

        <!-- Historique -->
        <div>
          <h2 class="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">{{ t().rewards.historyTitle }}</h2>
          <ul class="space-y-2">
            @for (c of rewards.week(); track c.id) {
              @let title = i18n.taskTitle(c.taskTitle);
              <li class="flex items-center gap-3 rounded-2xl bg-surface px-4 py-3 shadow-sm">
                <div class="min-w-0 flex-1">
                  <p class="truncate text-[15px] text-ink">{{ title }}</p>
                  <p class="mt-0.5 text-xs text-muted">
                    @if (c.completedBy) { {{ c.completedBy }} · }{{ when(c) }}
                  </p>
                </div>
                <span class="shrink-0 text-sm font-semibold text-calm-ink">{{ t().rewards.points(c.basePoints + c.bonusPoints) }}</span>
                @if (c.bonusPoints > 0) {
                  <span class="tp-bonus shrink-0" [attr.aria-label]="t().rewards.bonusAria" [title]="t().rewards.bonusAria">⚡</span>
                }
                <button class="tp-action-btn shrink-0" [class.tp-action-danger]="pendingDelete() === c.id"
                  (click)="requestDelete(c)" [attr.aria-label]="t().rewards.deleteAria(title)">
                  @if (pendingDelete() === c.id) {
                    <span>{{ t().common.confirmDelete }}</span>
                  } @else {
                    <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
                    </svg>
                  }
                </button>
              </li>
            } @empty {
              <li class="rounded-2xl bg-soft px-4 py-6 text-center text-sm text-muted">{{ t().rewards.historyEmpty }}</li>
            }
          </ul>
        </div>
      }
    </section>

    @if (toast()) {
      <p class="tp-toast" role="status">{{ toast() }}</p>
    }
  `,
})
export class RewardsComponent {
  protected readonly rewards = inject(RewardsStore);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  /** Suppression en 2 taps : 1er tap arme le bouton 3 s, 2e tap supprime. */
  protected readonly pendingDelete = signal<string | null>(null);
  protected readonly toast = signal('');
  private deleteTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.deleteTimer));
    void this.rewards.refresh();
  }

  /** Jour abrégé + heure 24 h (« Lun 14:05 »), dans le fuseau du téléphone. */
  protected when(c: Completion): string {
    const d = new Date(c.completedAt);
    return `${this.i18n.weekday(d.getDay() as Weekday)} ${formatHHmm(d)}`;
  }

  async requestDelete(c: Completion): Promise<void> {
    clearTimeout(this.deleteTimer);
    if (this.pendingDelete() !== c.id) {
      this.pendingDelete.set(c.id);
      this.deleteTimer = setTimeout(() => this.pendingDelete.set(null), DELETE_CONFIRM_MS);
      return;
    }
    this.pendingDelete.set(null);
    await this.rewards.removeCompletion(c.id);
    this.toast.set(this.t().rewards.deleted);
    setTimeout(() => this.toast() === this.t().rewards.deleted && this.toast.set(''), 2200);
  }
}
