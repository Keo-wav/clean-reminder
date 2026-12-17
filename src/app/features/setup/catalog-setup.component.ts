import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { CatalogTask, STARTER_CATALOG } from '../../core/catalog';
import { HouseholdService } from '../../core/household.service';
import { I18n } from '../../core/i18n.service';
import { TaskStore } from '../../core/task-store.service';

@Component({
  selector: 'tp-catalog-setup',
  template: `
    <main class="mx-auto max-w-md px-6 pb-36 pt-[max(2.5rem,env(safe-area-inset-top))]">
      <h1 class="text-3xl font-semibold tracking-tight">{{ t().catalog.title }}</h1>
      <p class="mt-2 text-muted">{{ t().catalog.hint }}</p>
      <div class="mt-5 flex gap-2">
        <button class="tp-chip" (click)="selectAll(true)">{{ t().catalog.all }}</button>
        <button class="tp-chip" (click)="selectAll(false)">{{ t().catalog.none }}</button>
      </div>

      @for (group of groups; track group.room) {
        <h2 class="mb-2 mt-7 text-xs font-semibold uppercase tracking-wider text-muted">{{ i18n.room(group.room) }}</h2>
        <ul class="space-y-2">
          @for (item of group.items; track item.key) {
            <li>
              <label class="flex cursor-pointer items-center gap-3 rounded-2xl border border-line p-3.5 transition active:scale-[0.99]"
                [class]="selected().has(item.key) ? 'bg-surface shadow-sm' : 'bg-soft'">
                <input type="checkbox" class="tp-check" [checked]="selected().has(item.key)" (change)="toggle(item.key)" />
                <span class="flex-1">
                  <span class="block text-[15px]" [class.text-muted]="!selected().has(item.key)">{{ titleOf(item) }}</span>
                  <span class="text-xs text-muted">{{ i18n.frequency(item.frequencyDays) }}</span>
                </span>
                <span class="tp-duration">{{ t().common.min(item.durationMinutes) }}</span>
              </label>
            </li>
          }
        </ul>
      }
    </main>
    <div class="fixed inset-x-0 bottom-0 bg-gradient-to-t from-linen via-linen to-transparent px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6">
      <button class="tp-btn-primary mx-auto block w-full max-w-md" [disabled]="busy()" (click)="activate()">
        {{ busy() ? t().catalog.activating : t().catalog.activate(selected().size) }}
      </button>
    </div>
  `,
})
export class CatalogSetupComponent {
  private readonly store = inject(TaskStore);
  private readonly household = inject(HouseholdService);
  private readonly router = inject(Router);
  protected readonly i18n = inject(I18n);
  protected readonly t = this.i18n.t;

  protected readonly selected = signal(new Set(STARTER_CATALOG.map((t) => t.key)));
  protected readonly busy = signal(false);
  protected readonly groups = Object.entries(
    STARTER_CATALOG.reduce<Record<string, CatalogTask[]>>((acc, t) => {
      (acc[t.room ?? 'Autre'] ??= []).push(t);
      return acc;
    }, {}),
  ).map(([room, items]) => ({ room, items }));

  protected titleOf(item: CatalogTask): string {
    return this.i18n.lang() === 'en' ? item.titleEn : item.title;
  }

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
      const chosen = STARTER_CATALOG.filter((item) => this.selected().has(item.key)).map((item) => ({
        title: this.titleOf(item),
        durationMinutes: item.durationMinutes,
        frequencyDays: item.frequencyDays,
        room: item.room,
      }));
      await this.store.addTasks(chosen);
      this.household.completeOnboarding();
      await this.router.navigateByUrl('/todo');
    } finally {
      this.busy.set(false);
    }
  }
}
