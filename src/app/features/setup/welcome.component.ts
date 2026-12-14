import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { HouseholdService } from '../../core/household.service';

@Component({
  selector: 'tp-welcome',
  imports: [FormsModule],
  template: `
    <main class="mx-auto flex min-h-dvh max-w-md flex-col px-6 pb-10 pt-[max(3rem,env(safe-area-inset-top))]">
      <div class="flex-1">
        <div class="tp-logo mb-8"><span></span></div>
        <h1 class="text-4xl font-semibold tracking-tight text-zinc-50">TidyPulse</h1>
        <p class="mt-3 text-lg leading-relaxed text-zinc-400">
          Des micro-tâches de 2 à 10 minutes, proposées uniquement pendant vos temps creux.
        </p>
        @if (!household.syncEnabled) {
          <p class="mt-6 rounded-xl bg-amber-400/10 p-3 text-sm text-amber-300">
            Mode local : Supabase n'est pas configuré, la synchronisation entre téléphones est désactivée.
          </p>
        }
      </div>

      @if (mode() === 'choose') {
        <div class="space-y-3">
          <button class="tp-btn-primary w-full" [disabled]="busy()" (click)="create()">
            {{ busy() ? 'Création…' : 'Créer un foyer' }}
          </button>
          <button class="tp-btn-ghost w-full" (click)="mode.set('join')">Rejoindre un foyer</button>
        </div>
      } @else {
        <form class="space-y-3" (ngSubmit)="join()">
          <label class="block text-sm text-zinc-400" for="code">Code du foyer</label>
          <input id="code" name="code" class="tp-input w-full text-center font-mono text-2xl uppercase tracking-widest"
            placeholder="APPART-482" autocomplete="off" autocapitalize="characters" [(ngModel)]="code" required />
          @if (error()) { <p class="text-sm text-rose-400">{{ error() }}</p> }
          <button class="tp-btn-primary w-full" type="submit" [disabled]="busy() || !code().trim()">
            {{ busy() ? 'Connexion…' : 'Rejoindre' }}
          </button>
          <button class="tp-btn-ghost w-full" type="button" (click)="mode.set('choose'); error.set('')">Retour</button>
        </form>
      }
    </main>
  `,
})
export class WelcomeComponent {
  protected readonly household = inject(HouseholdService);
  private readonly router = inject(Router);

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
        this.error.set('Code introuvable. Vérifie le format (ex : APPART-482).');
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
      this.error.set('Connexion au serveur impossible. Réessaie dans un instant.');
    } finally {
      this.busy.set(false);
    }
  }
}
