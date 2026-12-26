import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { HouseholdService } from './household.service';
import { I18n } from './i18n.service';
import { DEFAULT_ROOMS, MAX_ROOM_LENGTH, MAX_ROOMS } from './models';
import { SupabaseService } from './supabase.service';
import { TaskStore } from './task-store.service';

const CACHE_KEY = 'tidypulse.rooms';

export type RoomResult = 'ok' | 'empty' | 'duplicate' | 'too-many';

interface RoomCache {
  code: string;
  rooms: string[];
}

function cleanList(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  return value.filter((r): r is string => typeof r === 'string' && r.trim().length > 0);
}

/**
 * Pièces du foyer (`households.rooms`, migration 005) : partagées par les deux téléphones
 * et synchronisées en Realtime. Mise à jour optimiste, cache localStorage, et en mode
 * local la liste ne vit que dans ce cache.
 */
@Injectable({ providedIn: 'root' })
export class RoomStore {
  private readonly supabase = inject(SupabaseService);
  private readonly household = inject(HouseholdService);
  private readonly tasks = inject(TaskStore);
  private readonly i18n = inject(I18n);

  private readonly _rooms = signal<string[]>(this.readCache(this.household.code()));
  private channel: RealtimeChannel | null = null;

  readonly rooms = this._rooms.asReadonly();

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
      await this.supabase.ensureSession();
      const { data, error } = await client.from('households').select('rooms').eq('code', code);
      if (error) throw error;
      const rooms = cleanList((data as { rooms?: unknown }[] | null)?.[0]?.rooms);
      // Colonne absente (migration 005 pas encore appliquée) : on garde la liste actuelle.
      if (rooms && this.household.code() === code) this.setRooms(code, rooms);
    } catch (e) {
      console.warn('[CeCe] rooms', e);
    }
  }

  add(name: string): Promise<RoomResult> {
    const room = name.trim().slice(0, MAX_ROOM_LENGTH);
    const invalid = this.validate(room, null);
    if (invalid) return Promise.resolve(invalid);
    if (this._rooms().length >= MAX_ROOMS) return Promise.resolve('too-many');
    return this.save([...this._rooms(), room]);
  }

  async rename(room: string, name: string): Promise<RoomResult> {
    const next = name.trim().slice(0, MAX_ROOM_LENGTH);
    if (next === room || next === this.i18n.room(room)) return 'ok';
    const invalid = this.validate(next, room);
    if (invalid) return invalid;
    const result = await this.save(this._rooms().map((r) => (r === room ? next : r)));
    await this.tasks.renameRoom(room, next);
    return result;
  }

  /** Les tâches de la pièce passent en « Sans pièce ». */
  async remove(room: string): Promise<void> {
    await this.save(this._rooms().filter((r) => r !== room));
    await this.tasks.renameRoom(room, null);
  }

  /** Doublon : même nom que le nom stocké OU le nom affiché d'une autre pièce, sans tenir compte de la casse. */
  private validate(name: string, except: string | null): RoomResult | null {
    if (!name) return 'empty';
    const key = name.toLocaleLowerCase();
    const taken = this._rooms()
      .filter((r) => r !== except)
      .some((r) => r.toLocaleLowerCase() === key || this.i18n.room(r).toLocaleLowerCase() === key);
    return taken ? 'duplicate' : null;
  }

  private async save(rooms: string[]): Promise<RoomResult> {
    const code = this.household.code();
    if (!code) return 'ok';
    this.setRooms(code, rooms);
    const client = this.supabase.client;
    if (!client) return 'ok';
    try {
      await this.supabase.ensureSession();
      const { error } = await client.from('households').update({ rooms }).eq('code', code);
      if (error) throw error;
    } catch (e) {
      console.error('[CeCe] save rooms', e);
      void this.refresh(); // on revient à la liste du serveur
    }
    return 'ok';
  }

  private async connect(code: string | null): Promise<void> {
    const client = this.supabase.client;
    if (this.channel && client) {
      await client.removeChannel(this.channel);
      this.channel = null;
    }
    this._rooms.set(this.readCache(code));
    if (!code || !client) return;
    await this.refresh();
    this.channel = client
      .channel(`rooms:${code}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'households', filter: `code=eq.${code}` },
        (payload) => {
          const row = payload.new as { code?: string; rooms?: unknown };
          const rooms = cleanList(row?.rooms);
          if (row?.code === code && rooms) this.setRooms(code, rooms);
        },
      )
      .subscribe();
  }

  private setRooms(code: string, rooms: string[]): void {
    this._rooms.set(rooms);
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ code, rooms } satisfies RoomCache));
    } catch {
      /* quota plein : on ignore */
    }
  }

  private readCache(code: string | null): string[] {
    try {
      const cached = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as RoomCache | null;
      const rooms = cached?.code === code ? cleanList(cached?.rooms) : null;
      if (rooms) return rooms;
    } catch {
      /* cache illisible */
    }
    return [...DEFAULT_ROOMS];
  }
}
