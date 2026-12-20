import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { HouseholdService } from './household.service';
import { Completion, DEFAULT_WEEKLY_GOAL } from './models';
import { SupabaseService } from './supabase.service';
import { goalProgress, weekStart, weekTotals } from './weekly';

interface CompletionRow {
  id: string;
  household_code: string;
  task_id: string | null;
  task_title: string;
  completed_by: string | null;
  base_points: number;
  bonus_points: number;
  completed_at: string;
}

function fromRow(r: CompletionRow): Completion {
  return {
    id: r.id,
    householdCode: r.household_code,
    taskId: r.task_id,
    taskTitle: r.task_title,
    completedBy: r.completed_by,
    basePoints: r.base_points ?? 0,
    bonusPoints: r.bonus_points ?? 0,
    completedAt: r.completed_at,
  };
}

/**
 * Objectif commun de la semaine : réglages du foyer (households) et validations
 * (task_completions) de la semaine ISO en cours, synchronisées en Realtime.
 * Rien n'est chargé en mode local (pas de Supabase).
 */
@Injectable({ providedIn: 'root' })
export class RewardsStore {
  private readonly supabase = inject(SupabaseService);
  private readonly household = inject(HouseholdService);

  private readonly _goal = signal(DEFAULT_WEEKLY_GOAL);
  private readonly _rewardLabel = signal<string | null>(null);
  private readonly _completions = signal<Completion[]>([]);
  /** Rafraîchi à chaque chargement : fait basculer la semaine le lundi. */
  private readonly now = signal(new Date());
  private channel: RealtimeChannel | null = null;

  readonly enabled = this.supabase.enabled;
  readonly goal = this._goal.asReadonly();
  readonly rewardLabel = this._rewardLabel.asReadonly();
  /** Validations de la semaine en cours, de la plus récente à la plus ancienne. */
  readonly week = computed(() => {
    const start = weekStart(this.now()).getTime();
    return this._completions()
      .filter((c) => new Date(c.completedAt).getTime() >= start)
      .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  });
  readonly totals = computed(() => weekTotals(this.week()));
  readonly progress = computed(() => goalProgress(this.totals().total, this._goal()));

  constructor() {
    effect(() => {
      const code = this.household.code();
      untracked(() => void this.connect(code));
    });
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void this.refresh();
      });
      navigator.serviceWorker?.addEventListener('message', (e: MessageEvent<{ type?: string }>) => {
        if (e.data?.type === 'tidypulse:refresh') void this.refresh();
      });
    }
  }

  async refresh(): Promise<void> {
    const client = this.supabase.client;
    const code = this.household.code();
    if (!client || !code) return;
    const now = new Date();
    this.now.set(now);
    try {
      await this.supabase.ensureSession();
      const [household, completions] = await Promise.all([
        client.from('households').select('weekly_goal_points, current_reward_label').eq('code', code),
        client
          .from('task_completions')
          .select('*')
          .eq('household_code', code)
          .gte('completed_at', weekStart(now).toISOString()),
      ]);
      if (household.error) throw household.error;
      if (completions.error) throw completions.error;
      const settings = (household.data as { weekly_goal_points: number; current_reward_label: string | null }[] | null)?.[0];
      this._goal.set(settings?.weekly_goal_points || DEFAULT_WEEKLY_GOAL);
      this._rewardLabel.set(settings?.current_reward_label || null);
      this._completions.set(((completions.data ?? []) as CompletionRow[]).map(fromRow));
    } catch (e) {
      console.warn('[CeCe] rewards', e);
    }
  }

  /** Validation faite sur ce téléphone : visible tout de suite (l'écho Realtime est ignoré). */
  add(completion: Completion): void {
    this.now.set(new Date());
    this.upsert(completion);
  }

  /** Supprime une validation faite par erreur (les points disparaissent pour tout le foyer). */
  async removeCompletion(id: string): Promise<void> {
    this._completions.update((list) => list.filter((c) => c.id !== id));
    const client = this.supabase.client;
    if (!client) return;
    try {
      await this.supabase.ensureSession();
      const { error } = await client.from('task_completions').delete().eq('id', id);
      if (error) throw error;
    } catch (e) {
      console.error('[CeCe] remove completion', e);
      void this.refresh(); // on remet la ligne si le serveur l'a gardée
    }
  }

  /** Objectif (entier ≥ 1) et cadeau : les deux seules colonnes de households modifiables. */
  async saveGoal(goal: number, rewardLabel: string): Promise<void> {
    const client = this.supabase.client;
    const code = this.household.code();
    if (!client || !code) throw new Error('Synchro indisponible');
    if (!Number.isInteger(goal) || goal < 1) throw new Error('Objectif invalide');
    const label = rewardLabel.trim() || null;
    await this.supabase.ensureSession();
    const { error } = await client
      .from('households')
      .update({ weekly_goal_points: goal, current_reward_label: label })
      .eq('code', code);
    if (error) throw error;
    this._goal.set(goal);
    this._rewardLabel.set(label);
  }

  private upsert(completion: Completion): void {
    this._completions.update((list) =>
      list.some((c) => c.id === completion.id) ? list : [...list, completion],
    );
  }

  private async connect(code: string | null): Promise<void> {
    const client = this.supabase.client;
    if (this.channel && client) {
      await client.removeChannel(this.channel);
      this.channel = null;
    }
    this._completions.set([]);
    this._goal.set(DEFAULT_WEEKLY_GOAL);
    this._rewardLabel.set(null);
    if (!code || !client) return;
    await this.refresh();
    this.channel = client
      .channel(`completions:${code}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'task_completions', filter: `household_code=eq.${code}` },
        (payload) => {
          const row = payload.new as CompletionRow;
          if (row?.id && row.household_code === code) this.upsert(fromRow(row));
        },
      )
      // Pas de filtre : Supabase n'applique pas les filtres aux DELETE (old ne contient que l'id).
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'task_completions' }, (payload) => {
        const id = (payload.old as Partial<CompletionRow>).id;
        if (id) this._completions.update((list) => list.filter((c) => c.id !== id));
      })
      .subscribe();
  }
}
