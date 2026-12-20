import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { HouseholdService } from '../../core/household.service';
import { I18n } from '../../core/i18n.service';
import { LangSwitchComponent } from '../../shared/lang-switch.component';

@Component({
  selector: 'tp-welcome',
  imports: [FormsModule, LangSwitchComponent],
  template: `
    <main class="mx-auto flex min-h-dvh max-w-md flex-col px-6 pb-10 pt-[max(3rem,env(safe-area-inset-top))]">
      <div class="flex-1">
        <div class="mb-8 flex items-start justify-between">
          <div class="tp-logo"><span></span></div>
          <tp-lang-switch />
        </div>
        <h1 class="text-4xl font-semibold tracking-tight text-ink">CeCe</h1>
        <p class="mt-1 text-sm font-medium tracking-wide text-muted">Chore Companion</p>
        <p class="mt-3 text-lg leading-relaxed text-muted">
          {{ t().welcome.tagline }}
        </p>
        @if (!household.syncEnabled) {
          <p class="mt-6 rounded-2xl bg-terra-soft p-3 text-sm text-terra-ink">
            {{ t().welcome.localMode }}
          </p>
        }
      </div>

      @if (mode() === 'choose') {
        <div class="space-y-3">
          <button class="tp-btn-primary w-full" [disabled]="busy()" (click)="create()">
            {{ busy() ? t().welcome.creating : t().welcome.create }}
          </button>
          <button class="tp-btn-ghost w-full" (click)="mode.set('join')">{{ t().welcome.join }}</button>
        </div>
      } @else {
        <form class="space-y-3" (ngSubmit)="join()">
          <label class="block text-sm text-muted" for="code">{{ t().welcome.codeLabel }}</label>
          <input id="code" name="code" class="tp-input w-full text-center font-mono text-2xl uppercase tracking-widest"
            placeholder="APPART-482" autocomplete="off" autocapitalize="characters" [(ngModel)]="code" required />
          @if (error()) { <p class="text-sm text-danger-ink">{{ error() }}</p> }
          <button class="tp-btn-primary w-full" type="submit" [disabled]="busy() || !code().trim()">
            {{ busy() ? t().welcome.joining : t().welcome.joinSubmit }}
          </button>
          <button class="tp-btn-ghost w-full" type="button" (click)="mode.set('choose'); error.set('')">{{ t().common.back }}</button>
        </form>
      }
    </main>
  `,
})
export class WelcomeComponent {
  protected readonly household = inject(HouseholdService);
  private readonly router = inject(Router);
  protected readonly t = inject(I18n).t;

  protected readonly mode = signal<'choose' | 'join'>('choose');
  protected readonly code = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  async create(): Promise<void> {
    await this.run(async () => {
      await this.household.createHousehold();
      await this.router.navigateByUrl('/setup/profile');
    });
  }

  async join(): Promise<void> {
    await this.run(async () => {
      const ok = await this.household.joinHousehold(this.code());
      if (!ok) {
        this.error.set(this.t().welcome.unknownCode);
        return;
      }
      await this.router.navigateByUrl('/setup/profile');
    });
  }

  private async run(fn: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      await fn();
    } catch (e) {
      console.error(e);
      this.error.set(this.t().welcome.serverError);
    } finally {
      this.busy.set(false);
    }
  }
}
