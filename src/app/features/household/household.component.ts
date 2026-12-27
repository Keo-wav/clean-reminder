import { Component, computed, inject, linkedSignal, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { HouseholdService } from '../../core/household.service';
import { I18n } from '../../core/i18n.service';
import { TimeSlot } from '../../core/models';
import { PushService } from '../../core/push.service';
import { RewardsStore } from '../../core/rewards-store.service';
import { isValidSlot } from '../../core/slots';
import { TaskStore } from '../../core/task-store.service';
import { APP_VERSION } from '../../core/version';
import { LangSwitchComponent } from '../../shared/lang-switch.component';
import { RoomEditorComponent } from '../../shared/room-editor.component';
import { SlotEditorComponent } from '../../shared/slot-editor.component';

@Component({
  selector: 'tp-household',
  imports: [FormsModule, SlotEditorComponent, LangSwitchComponent, RoomEditorComponent],
  template: `
    <header class="flex items-center justify-between gap-3 px-6 pt-[max(1.75rem,env(safe-area-inset-top))]">
      <h1 class="text-2xl font-semibold tracking-tight">{{ t().household.title }}</h1>
      <tp-lang-switch />
    </header>

    <section class="space-y-8 px-6 pb-10 pt-6">
      <!-- Code foyer -->
      <div class="tp-card text-center">
        <p class="text-xs uppercase tracking-wider text-muted">{{ t().household.code }}</p>
        <p class="tp-selectable mt-2 font-mono text-3xl font-semibold tracking-[0.2em] text-calm-ink">{{ household.code() }}</p>
        <button class="tp-btn-ghost mt-4 w-full" (click)="share()">{{ shared() ? t().household.copied : t().household.share }}</button>
        <p class="mt-3 text-xs text-muted">
          @switch (store.syncState()) {
            @case ('synced') { {{ t().household.synced }} }
            @case ('syncing') { {{ t().household.syncing }} }
            @case ('error') { {{ t().household.syncError }} }
            @case ('local') { {{ t().household.local }} }
          }
        </p>
        @if (household.members().length) {
          <p class="mt-2 text-sm text-muted">{{ t().household.members(memberNames()) }}</p>
        }
      </div>

      <!-- Objectif de la semaine (households.weekly_goal_points / current_reward_label) -->
      @if (rewards.enabled) {
        <div>
          <h2 class="text-lg font-semibold">{{ t().household.goalTitle }}</h2>
          <p class="mb-3 mt-1 text-sm text-muted">{{ t().household.goalHint }}</p>
          <div class="grid grid-cols-[6.5rem_1fr] gap-3">
            <label class="block">
              <span class="text-xs text-muted">{{ t().household.goalLabel }}</span>
              <input name="goal" type="number" inputmode="numeric" min="1" step="1" class="tp-input mt-1.5 w-full text-center"
                [ngModel]="goal()" (ngModelChange)="goal.set($event)" />
            </label>
            <label class="block">
              <span class="text-xs text-muted">{{ t().household.rewardLabel }}</span>
              <input name="reward" class="tp-input mt-1.5 w-full" maxlength="60" [placeholder]="t().household.rewardPlaceholder"
                [(ngModel)]="reward" />
            </label>
          </div>
          @if (goalDirty()) {
            <button class="tp-btn-primary mt-4 w-full" [disabled]="!goalValid() || savingGoal()" (click)="saveGoal()">
              {{ savingGoal() ? t().common.saving : t().common.save }}
            </button>
          }
          @if (goalMessage()) { <p class="mt-2 text-center text-sm text-muted">{{ goalMessage() }}</p> }
        </div>
      }

      <!-- Pièces du foyer (households.rooms) -->
      <div>
        <h2 class="text-lg font-semibold">{{ t().household.roomsTitle }}</h2>
        <p class="mb-3 mt-1 text-sm text-muted">{{ t().household.roomsHint }}</p>
        <tp-room-editor />
      </div>

      <!-- Notifications -->
      <div>
        <h2 class="text-lg font-semibold">{{ t().household.notifTitle }}</h2>
        <p class="mb-3 mt-1 text-sm text-muted">{{ t().household.notifHint }}</p>
        @switch (push.status()) {
          @case ('subscribed') {
            <div class="flex items-center justify-between rounded-2xl bg-calm p-4">
              <span class="text-calm-ink">{{ t().household.notifOn }}</span>
              <button class="text-sm text-calm-ink underline" (click)="push.disable()">{{ t().household.disable }}</button>
            </div>
          }
          @case ('unsupported') { <p class="tp-note">{{ t().household.unsupported }}</p> }
          @case ('unconfigured') { <p class="tp-note">{{ t().household.unconfigured }}</p> }
          @case ('denied') { <p class="tp-note">{{ t().household.denied }}</p> }
          @default {
            <button class="tp-btn-primary w-full" [disabled]="push.status() === 'busy'" (click)="push.enable()">
              {{ push.status() === 'busy' ? t().household.enabling : push.status() === 'error' ? t().household.retry : t().household.enable }}
            </button>
          }
        }
      </div>

      <!-- Profil & créneaux -->
      <div>
        <h2 class="text-lg font-semibold">{{ t().household.profile }}</h2>
        <input name="name" class="tp-input mt-3 w-full" maxlength="40" [(ngModel)]="name" [attr.aria-label]="t().household.nameAria" />
        <h3 class="mb-3 mt-6 font-medium text-ink">{{ t().household.mySlots }}</h3>
        <tp-slot-editor [(slots)]="slots" />
        @if (dirty()) {
          <button class="tp-btn-primary mt-4 w-full" [disabled]="!canSave() || saving()" (click)="save()">
            {{ saving() ? t().common.saving : t().common.save }}
          </button>
        }
        @if (message()) { <p class="mt-2 text-center text-sm text-muted">{{ message() }}</p> }
      </div>

      <button class="w-full py-3 text-sm text-danger-ink" (click)="leave()">{{ t().household.leave }}</button>
      <p class="pb-2 text-center text-xs text-muted">{{ t().household.version(version) }}</p>
    </section>
  `,
})
export class HouseholdComponent implements OnInit {
  protected readonly household = inject(HouseholdService);
  protected readonly push = inject(PushService);
  protected readonly store = inject(TaskStore);
  protected readonly rewards = inject(RewardsStore);
  private readonly i18n = inject(I18n);
  private readonly router = inject(Router);

  protected readonly t = this.i18n.t;
  protected readonly version = APP_VERSION;
  private readonly profile = this.household.profile;
  protected readonly name = signal(this.profile()?.displayName ?? '');
  protected readonly slots = signal<TimeSlot[]>(this.profile()?.slots ?? []);
  protected readonly saving = signal(false);
  protected readonly shared = signal(false);
  protected readonly message = signal('');

  protected readonly memberNames = computed(() => this.household.members().map((m) => m.displayName).join(' & '));
  protected readonly dirty = computed(
    () =>
      this.name() !== (this.profile()?.displayName ?? '') ||
      JSON.stringify(this.slots()) !== JSON.stringify(this.profile()?.slots ?? []),
  );
  protected readonly canSave = computed(() => this.name().trim().length > 0 && this.slots().every(isValidSlot));

  // Objectif : suit la valeur du serveur tant qu'on ne l'a pas modifiée (linkedSignal).
  protected readonly goal = linkedSignal<number | string | null>(() => this.rewards.goal());
  protected readonly reward = linkedSignal(() => this.rewards.rewardLabel() ?? '');
  protected readonly savingGoal = signal(false);
  protected readonly goalMessage = signal('');
  private readonly goalNumber = computed(() => Number(this.goal()));
  protected readonly goalValid = computed(() => {
    const raw = this.goal();
    return raw !== null && raw !== '' && Number.isInteger(this.goalNumber()) && this.goalNumber() >= 1;
  });
  protected readonly goalDirty = computed(
    () => this.goalNumber() !== this.rewards.goal() || this.reward().trim() !== (this.rewards.rewardLabel() ?? ''),
  );

  ngOnInit(): void {
    this.household.loadMembers().catch((e: unknown) => console.warn(e));
  }

  async saveGoal(): Promise<void> {
    if (!this.goalValid()) return;
    this.savingGoal.set(true);
    this.goalMessage.set('');
    try {
      await this.rewards.saveGoal(this.goalNumber(), this.reward());
      this.goalMessage.set(this.t().household.saved);
    } catch {
      this.goalMessage.set(this.t().household.saveError);
    } finally {
      this.savingGoal.set(false);
    }
  }

  async save(): Promise<void> {
    this.saving.set(true);
    this.message.set('');
    try {
      await this.household.saveProfile(this.name(), this.slots());
      // Reprend la version normalisée ("HH:mm" strict) pour que `dirty` retombe à false.
      this.slots.set(this.profile()?.slots ?? []);
      this.message.set(this.t().household.saved);
      void this.household.loadMembers().catch(() => undefined);
    } catch {
      this.message.set(this.t().household.saveError);
    } finally {
      this.saving.set(false);
    }
  }

  async share(): Promise<void> {
    const code = this.household.code() ?? '';
    try {
      if (navigator.share) {
        await navigator.share({ title: 'CeCe', text: this.t().household.shareText(code), url: location.origin });
        return;
      }
      await navigator.clipboard.writeText(code);
      this.shared.set(true);
      setTimeout(() => this.shared.set(false), 2000);
    } catch {
      /* partage annulé */
    }
  }

  async leave(): Promise<void> {
    if (!confirm(this.t().household.leaveConfirm)) return;
    await this.push.disable().catch(() => undefined);
    await this.household.leave();
    await this.router.navigateByUrl('/setup');
  }
}
