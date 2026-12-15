import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { HouseholdService } from '../../core/household.service';
import { I18n } from '../../core/i18n.service';
import { TimeSlot } from '../../core/models';
import { isValidSlot, newSlot, WEEK, WEEKEND } from '../../core/slots';
import { SlotEditorComponent } from '../../shared/slot-editor.component';

@Component({
  selector: 'tp-profile-setup',
  imports: [FormsModule, SlotEditorComponent],
  template: `
    <main class="mx-auto max-w-md px-6 pb-32 pt-[max(2.5rem,env(safe-area-inset-top))]">
      <p class="text-sm font-medium text-emerald-400">{{ t().profile.household(household.code() ?? '') }}</p>
      <h1 class="mt-1 text-3xl font-semibold tracking-tight">{{ t().profile.title }}</h1>

      <label class="mt-8 block text-sm text-zinc-400" for="name">{{ t().profile.nameLabel }}</label>
      <input id="name" name="name" class="tp-input mt-2 w-full text-lg" [placeholder]="t().profile.namePlaceholder" maxlength="40"
        [(ngModel)]="name" autocomplete="given-name" />

      <h2 class="mt-10 text-lg font-semibold">{{ t().profile.slotsTitle }}</h2>
      <p class="mb-4 mt-1 text-sm text-zinc-400">{{ t().profile.slotsHint }}</p>
      <tp-slot-editor [(slots)]="slots" />

      @if (error()) { <p class="mt-4 text-sm text-rose-400">{{ error() }}</p> }
    </main>
    <div class="fixed inset-x-0 bottom-0 bg-gradient-to-t from-zinc-950 via-zinc-950 to-transparent px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-6">
      <button class="tp-btn-primary mx-auto block w-full max-w-md" [disabled]="!canSave() || busy()" (click)="save()">
        {{ busy() ? t().common.saving : t().profile.continue }}
      </button>
    </div>
  `,
})
export class ProfileSetupComponent {
  protected readonly household = inject(HouseholdService);
  private readonly router = inject(Router);
  protected readonly t = inject(I18n).t;

  protected readonly name = signal(this.household.profile()?.displayName ?? '');
  protected readonly slots = signal<TimeSlot[]>(
    this.household.profile()?.slots.length
      ? this.household.profile()!.slots
      : [newSlot(WEEK, '12:30', '13:30'), newSlot(WEEK, '18:15', '19:00'), newSlot(WEEKEND, '10:30', '11:30')],
  );
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly canSave = computed(() => this.name().trim().length > 0 && this.slots().every(isValidSlot));

  async save(): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await this.household.saveProfile(this.name(), this.slots());
      const next = this.household.onboarding() === 'catalog' ? '/setup/catalog' : '/todo';
      await this.router.navigateByUrl(next);
    } catch (e) {
      console.error(e);
      this.error.set(this.t().profile.saveError);
    } finally {
      this.busy.set(false);
    }
  }
}
