import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { HouseholdService } from '../../core/household.service';
import { TimeSlot } from '../../core/models';
import { PushService } from '../../core/push.service';
import { isValidSlot } from '../../core/slots';
import { TaskStore } from '../../core/task-store.service';
import { SlotEditorComponent } from '../../shared/slot-editor.component';

@Component({
  selector: 'tp-household',
  imports: [FormsModule, SlotEditorComponent],
  template: `
    <header class="px-6 pt-[max(1.75rem,env(safe-area-inset-top))]">
      <h1 class="text-2xl font-semibold tracking-tight">Foyer & créneaux</h1>
    </header>

    <section class="space-y-8 px-6 pb-10 pt-6">
      <!-- Code foyer -->
      <div class="tp-card text-center">
        <p class="text-xs uppercase tracking-wider text-zinc-500">Code du foyer</p>
        <p class="mt-2 font-mono text-3xl font-semibold tracking-[0.2em] text-emerald-300">{{ household.code() }}</p>
        <button class="tp-btn-ghost mt-4 w-full" (click)="share()">{{ shared() ? 'Copié ✓' : 'Partager le code' }}</button>
        <p class="mt-3 text-xs text-zinc-500">
          @switch (store.syncState()) {
            @case ('synced') { ● Synchronisé }
            @case ('syncing') { ◌ Synchronisation… }
            @case ('error') { ⚠ Synchro en échec — vérifie ta connexion }
            @case ('local') { Mode local (Supabase non configuré) }
          }
        </p>
        @if (household.members().length) {
          <p class="mt-2 text-sm text-zinc-400">Membres : {{ memberNames() }}</p>
        }
      </div>

      <!-- Notifications -->
      <div>
        <h2 class="text-lg font-semibold">Notifications</h2>
        <p class="mb-3 mt-1 text-sm text-zinc-400">Un rappel par créneau, avec les boutons d'action directement dans la notification.</p>
        @switch (push.status()) {
          @case ('subscribed') {
            <div class="flex items-center justify-between rounded-2xl bg-emerald-400/10 p-4">
              <span class="text-emerald-300">🔔 Notifications activées</span>
              <button class="text-sm text-zinc-400 underline" (click)="push.disable()">Désactiver</button>
            </div>
          }
          @case ('unsupported') { <p class="tp-note">Installe l'app (menu ⋮ → « Ajouter à l'écran d'accueil ») pour activer les notifications.</p> }
          @case ('unconfigured') { <p class="tp-note">Push indisponible : renseigne Supabase et la clé VAPID dans environment.ts.</p> }
          @case ('denied') { <p class="tp-note">Notifications bloquées : autorise-les dans les réglages Android du site.</p> }
          @default {
            <button class="tp-btn-primary w-full" [disabled]="push.status() === 'busy'" (click)="push.enable()">
              {{ push.status() === 'busy' ? 'Activation…' : push.status() === 'error' ? 'Réessayer' : 'Activer les notifications' }}
            </button>
          }
        }
      </div>

      <!-- Profil & créneaux -->
      <div>
        <h2 class="text-lg font-semibold">Mon profil</h2>
        <input name="name" class="tp-input mt-3 w-full" maxlength="40" [(ngModel)]="name" aria-label="Prénom" />
        <h3 class="mb-3 mt-6 font-medium text-zinc-300">Mes créneaux creux</h3>
        <tp-slot-editor [(slots)]="slots" />
        @if (dirty()) {
          <button class="tp-btn-primary mt-4 w-full" [disabled]="!canSave() || saving()" (click)="save()">
            {{ saving() ? 'Enregistrement…' : 'Enregistrer' }}
          </button>
        }
        @if (message()) { <p class="mt-2 text-center text-sm text-zinc-400">{{ message() }}</p> }
      </div>

      <button class="w-full py-3 text-sm text-rose-400/80" (click)="leave()">Quitter ce foyer sur cet appareil</button>
    </section>
  `,
})
export class HouseholdComponent implements OnInit {
  protected readonly household = inject(HouseholdService);
  protected readonly push = inject(PushService);
  protected readonly store = inject(TaskStore);
  private readonly router = inject(Router);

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

  ngOnInit(): void {
    this.household.loadMembers().catch((e: unknown) => console.warn(e));
  }

  async save(): Promise<void> {
    this.saving.set(true);
    this.message.set('');
    try {
      await this.household.saveProfile(this.name(), this.slots());
      this.message.set('Enregistré ✓');
      void this.household.loadMembers().catch(() => undefined);
    } catch {
      this.message.set("Échec de l'enregistrement sur le serveur.");
    } finally {
      this.saving.set(false);
    }
  }

  async share(): Promise<void> {
    const code = this.household.code() ?? '';
    const text = `Rejoins notre foyer TidyPulse avec le code ${code}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'TidyPulse', text, url: location.origin });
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
    if (!confirm('Quitter le foyer sur ce téléphone ? Les tâches restent pour l’autre membre.')) return;
    await this.push.disable().catch(() => undefined);
    await this.household.leave();
    await this.router.navigateByUrl('/setup');
  }
}
