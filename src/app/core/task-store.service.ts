import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { HouseholdService } from './household.service';
import { Completion, DEFAULT_EFFORT, isEffortPoints, isTaskDuration, isTaskFrequency, NewTask, Task } from './models';
import { RewardsStore } from './rewards-store.service';
import { bonusPoints, NotificationState } from './rewards';
import { SupabaseService } from './supabase.service';

const CACHE_KEY = 'tidypulse.tasks';
const SNOOZE_HOURS = 2;

interface TaskRow {
  id: string;
  household_code: string;
  title: string;
  duration_minutes: number;
  frequency_days: number;
  room: string | null;
  last_completed_at: string | null;
  snoozed_until: string | null;
  is_active: boolean;
  effort_points: number;
}

function fromRow(r: TaskRow): Task {
  return {
    id: r.id,
    householdCode: r.household_code,
    title: r.title,
    durationMinutes: isTaskDuration(r.duration_minutes) ? r.duration_minutes : 5,
    frequencyDays: isTaskFrequency(r.frequency_days) ? r.frequency_days : 30,
    ...(r.room ? { room: r.room } : {}),
    lastCompletedAt: r.last_completed_at,
    snoozedUntil: r.snoozed_until,
    isActive: r.is_active,
    effortPoints: isEffortPoints(r.effort_points) ? r.effort_points : DEFAULT_EFFORT,
  };
}

function toRow(t: Task): TaskRow {
  return {
    id: t.id,
    household_code: t.householdCode,
    title: t.title,
    duration_minutes: t.durationMinutes,
    frequency_days: t.frequencyDays,
    room: t.room ?? null,
    last_completed_at: t.lastCompletedAt,
    snoozed_until: t.snoozedUntil,
    is_active: t.isActive,
    effort_points: t.effortPoints,
  };
}

export type SyncState = 'local' | 'syncing' | 'synced' | 'error';

/** Points gagnés par une validation : pénibilité + bonus « Réactivité ». */
export interface CompletionPoints {
  base: number;
  bonus: number;
}

/**
 * Source de vérité des tâches : signal local (mise à jour optimiste + cache localStorage),
 * synchronisé avec Supabase (lecture initiale + Realtime) quand il est configuré.
 */
@Injectable({ providedIn: 'root' })
export class TaskStore {
  private readonly supabase = inject(SupabaseService);
  private readonly household = inject(HouseholdService);
  private readonly rewards = inject(RewardsStore);

  private readonly _tasks = signal<Task[]>(this.readCache());
  private readonly _sync = signal<SyncState>(this.supabase.enabled ? 'syncing' : 'local');
  /** Dernière notification reçue par CE téléphone (devices.last_notified_*), pour le bonus. */
  private readonly _notification = signal<NotificationState | null>(null);
  private channel: RealtimeChannel | null = null;

  readonly tasks = this._tasks.asReadonly();
  readonly activeTasks = computed(() => this._tasks().filter((t) => t.isActive));
  readonly syncState = this._sync.asReadonly();
  readonly notification = this._notification.asReadonly();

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
    try {
      this._sync.set('syncing');
      await this.supabase.ensureSession();
      const { data, error } = await client.from('tasks').select('*').eq('household_code', code).order('created_at');
      if (error) throw error;
      this.setTasks((data as TaskRow[]).map(fromRow));
      this._sync.set('synced');
    } catch (e) {
      console.error('[CeCe] sync', e);
      this._sync.set('error');
    }
    await this.loadNotification();
  }

  /** Points que rapporterait la validation de cette tâche maintenant. */
  completionPoints(task: Task, now = new Date()): CompletionPoints {
    return { base: task.effortPoints, bonus: bonusPoints(task, this._notification(), now) };
  }

  async addTasks(items: readonly NewTask[]): Promise<void> {
    const code = this.household.code();
    if (!code || items.length === 0) return;
    const created: Task[] = items.map((i) => ({
      id: crypto.randomUUID(),
      householdCode: code,
      title: i.title.trim(),
      durationMinutes: i.durationMinutes,
      frequencyDays: i.frequencyDays,
      ...(i.room ? { room: i.room } : {}),
      lastCompletedAt: null,
      snoozedUntil: null,
      isActive: true,
      effortPoints: i.effortPoints ?? DEFAULT_EFFORT,
    }));
    this.setTasks([...this._tasks(), ...created]);
    await this.remote((c) => c.from('tasks').insert(created.map(toRow)));
  }

  /**
   * Marque la tâche faite et enregistre la validation dans task_completions.
   * Les points sont calculés sur l'état AVANT la mise à jour (snooze encore visible).
   */
  async markDone(id: string): Promise<CompletionPoints | null> {
    const task = this._tasks().find((t) => t.id === id);
    if (!task) return null;
    const now = new Date();
    const points = this.completionPoints(task, now);
    this.consumeNotification(id);
    // id généré ici : la jauge se met à jour tout de suite et l'écho Realtime est dédoublonné.
    const completion: Completion = {
      id: crypto.randomUUID(),
      householdCode: task.householdCode,
      taskId: task.id,
      taskTitle: task.title,
      completedBy: this.household.profile()?.displayName || null,
      basePoints: points.base,
      bonusPoints: points.bonus,
      completedAt: now.toISOString(),
    };
    this.rewards.add(completion);
    await this.patch(id, { lastCompletedAt: now.toISOString(), snoozedUntil: null }, 'done');
    await this.remote((c) =>
      c.from('task_completions').insert({
        id: completion.id,
        household_code: completion.householdCode,
        task_id: completion.taskId,
        task_title: completion.taskTitle,
        completed_by: completion.completedBy,
        base_points: completion.basePoints,
        bonus_points: completion.bonusPoints,
        completed_at: completion.completedAt,
      }),
    );
    return points;
  }

  snooze(id: string, hours = SNOOZE_HOURS): Promise<void> {
    const until = new Date(Date.now() + hours * 3_600_000).toISOString();
    this.consumeNotification(id);
    return this.patch(id, { snoozedUntil: until }, 'later');
  }

  /** Édition : titre, durée, fréquence, pièce (pièce vide → null en base), pénibilité si fournie. */
  updateTask(id: string, changes: NewTask): Promise<void> {
    const title = changes.title.trim();
    if (!title) return Promise.resolve();
    return this.patch(id, {
      title,
      durationMinutes: changes.durationMinutes,
      frequencyDays: changes.frequencyDays,
      room: changes.room || undefined,
      ...(changes.effortPoints ? { effortPoints: changes.effortPoints } : {}),
    });
  }

  setActive(id: string, isActive: boolean): Promise<void> {
    return this.patch(id, { isActive });
  }

  /** Pièce renommée (next) ou supprimée (null) : toutes les tâches du foyer qui y étaient suivent. */
  async renameRoom(room: string, next: string | null): Promise<void> {
    const code = this.household.code();
    if (!code) return;
    this.setTasks(
      this._tasks().map((t) => {
        if (t.room !== room) return t;
        const { room: _old, ...rest } = t;
        return next ? { ...rest, room: next } : rest;
      }),
    );
    await this.remote((c) => c.from('tasks').update({ room: next }).eq('household_code', code).eq('room', room));
  }

  async remove(id: string): Promise<void> {
    this.setTasks(this._tasks().filter((t) => t.id !== id));
    await this.remote((c) => c.from('tasks').delete().eq('id', id));
  }

  private async patch(id: string, changes: Partial<Omit<Task, 'id'>>, resolution?: 'done' | 'later'): Promise<void> {
    const task = this._tasks().find((t) => t.id === id);
    if (!task) return;
    const next: Task = { ...task, ...changes };
    if (!next.room) delete next.room;
    this.setTasks(this._tasks().map((t) => (t.id === id ? next : t)));
    const { id: _id, household_code: _code, ...row } = toRow(next);
    await this.remote((c) => c.from('tasks').update(row).eq('id', id));
    if (resolution) void this.notifyResolution(id, resolution);
  }

  /** Annule les rappels en cours du foyer (et prévient l'autre téléphone). Best effort. */
  private async notifyResolution(taskId: string, resolution: 'done' | 'later'): Promise<void> {
    const client = this.supabase.client;
    if (!client) return;
    const { error } = await client.functions.invoke('notification-action', {
      body: {
        action: resolution === 'done' ? 'done' : 'snooze',
        taskId,
        deviceId: this.household.deviceId,
        alreadyApplied: true,
      },
    });
    if (error) console.warn('[CeCe] notification-action', error);
  }

  /** Miroir local de notification-action, qui remet last_notified_task_id à null côté serveur. */
  private consumeNotification(taskId: string): void {
    const state = this._notification();
    if (state?.lastNotifiedTaskId === taskId) this._notification.set({ ...state, lastNotifiedTaskId: null });
  }

  /** Best effort : sans cette info, simplement pas de bonus (n'affecte pas syncState). */
  private async loadNotification(): Promise<void> {
    const client = this.supabase.client;
    if (!client) return;
    try {
      const { data, error } = await client
        .from('devices')
        .select('last_notified_at, last_notified_task_id')
        .eq('id', this.household.deviceId);
      if (error) throw error;
      const row = (data as { last_notified_at: string | null; last_notified_task_id: string | null }[] | null)?.[0];
      this._notification.set(
        row ? { lastNotifiedAt: row.last_notified_at, lastNotifiedTaskId: row.last_notified_task_id } : null,
      );
    } catch (e) {
      console.warn('[CeCe] notification state', e);
    }
  }

  private async remote(
    op: (client: NonNullable<SupabaseService['client']>) => PromiseLike<{ error: unknown }>,
  ): Promise<void> {
    const client = this.supabase.client;
    if (!client) return;
    try {
      await this.supabase.ensureSession();
      const { error } = await op(client);
      if (error) throw error;
      this._sync.set('synced');
    } catch (e) {
      console.error('[CeCe] write', e);
      this._sync.set('error');
    }
  }

  private async connect(code: string | null): Promise<void> {
    const client = this.supabase.client;
    if (this.channel && client) {
      await client.removeChannel(this.channel);
      this.channel = null;
    }
    if (!code) {
      this.setTasks([]);
      return;
    }
    if (!client) return;
    await this.refresh();
    this.channel = client
      .channel(`tasks:${code}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'tasks', filter: `household_code=eq.${code}` },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const oldId = (payload.old as Partial<TaskRow>).id;
            this.setTasks(this._tasks().filter((t) => t.id !== oldId));
            return;
          }
          const task = fromRow(payload.new as TaskRow);
          const exists = this._tasks().some((t) => t.id === task.id);
          this.setTasks(exists ? this._tasks().map((t) => (t.id === task.id ? task : t)) : [...this._tasks(), task]);
        },
      )
      .subscribe();
  }

  private setTasks(tasks: Task[]): void {
    this._tasks.set(tasks);
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(tasks));
    } catch {
      /* quota plein : on ignore */
    }
  }

  private readCache(): Task[] {
    try {
      const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '[]') as Task[];
      // Cache écrit par une version antérieure à la pénibilité : effortPoints absent.
      return cached.map((t) => (isEffortPoints(t.effortPoints) ? t : { ...t, effortPoints: DEFAULT_EFFORT }));
    } catch {
      return [];
    }
  }
}
