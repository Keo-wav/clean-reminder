import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { CatalogTask, STARTER_CATALOG } from '../../core/catalog';
import { HouseholdService } from '../../core/household.service';
import { TaskStore } from '../../core/task-store.service';
import { frequencyLabel } from '../../core/time';

@Component({
  selector: 'tp-catalog-setup',
  template: `
    <main class="mx-auto max-w-md px-6 pb-36 pt-[max(2.5rem,env(safe-area-inset-top))]">
      <h1 class="text-3xl font-semibold tracking-tight">Vos micro-tâches</h1>
      <p class="mt-2 text-zinc-400">Une sélection pour démarrer. Décoche ce qui ne vous concerne pas.</p>
      <div class="mt-5 flex gap-2">
        <button class="tp-chip" (click)="selectAll(true)">Tout cocher</button>
        <button class="tp-chip" (click)="selectAll(false)">Tout décocher</button>
      </div>

      @for (group of groups; track group.room) {
        <h2 class="mb-2 mt-7 text-xs font-semibold uppercase tracking-wider text-zinc-500">{{ group.room }}</h2>
        <ul class="space-y-2">
          @for (t of group.items; track t.key) {
            <li>
              <label class="flex cursor-pointer items-center gap-3 rounded-2xl border border-white/5 bg-white/[0.03] p-3.5 transition active:scale-[0.99]"
                [class.opacity-50]="!selected().has(t.key)">
                <input type="checkbox" class="tp-check" [checked]="selected().has(t.key)" (change)="toggle(t.key)" />
                <span class="flex-1">
                  <span class="block text-[15px] text-zinc-100">{{ t.title }}</span>
                  <span class="text-xs text-zinc-500">{{ freq(t.frequencyDays) }}</span>
                </span>
                <span class="tp-duration">{{ t.durationMinutes }} min</span>
              </label>
            </li>
          }
        </ul>
      }
    </main>
    <div class="fixed inset-x-0 bottom-0 bg-gradient-to-t from-zinc-950 via-zinc-950 to-transparent px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6">
      <button class="tp-btn-primary mx-auto block w-full max-w-md" [disabled]="busy()" (click)="activate()">
        {{ busy() ? 'Activation…' : 'Activer ' + selected().size + ' micro-tâche' + (selected().size > 1 ? 's' : '') }}
      </button>
    </div>
  `,
})
export class CatalogSetupComponent {
  private readonly store = inject(TaskStore);
  private readonly household = inject(HouseholdService);
  private readonly router = inject(Router);

  protected readonly selected = signal(new Set(STARTER_CATALOG.map((t) => t.key)));
  protected readonly busy = signal(false);
  protected readonly freq = frequencyLabel;
  protected readonly groups = Object.entries(
    STARTER_CATALOG.reduce<Record<string, CatalogTask[]>>((acc, t) => {
      (acc[t.room ?? 'Autre'] ??= []).push(t);
      return acc;
    }, {}),
  ).map(([room, items]) => ({ room, items }));

  protected readonly count = computed(() => this.selected().size);

  toggle(key: string): void {
    this.selected.update((s) => {
      const next = new Set(s);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  selectAll(on: boolean): void {
    this.selected.set(new Set(on ? STARTER_CATALOG.map((t) => t.key) : []));
  }

  async activate(): Promise<void> {
    this.busy.set(true);
    try {
      const chosen = STARTER_CATALOG.filter((t) => this.selected().has(t.key)).map(
        ({ title, durationMinutes, frequencyDays, room }) => ({ title, durationMinutes, frequencyDays, room }),
      );
      await this.store.addTasks(chosen);
      this.household.completeOnboarding();
      await this.router.navigateByUrl('/todo');
    } finally {
      this.busy.set(false);
    }
  }
}
