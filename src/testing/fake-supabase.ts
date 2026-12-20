import { Provider } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import type { SupabaseClient } from '@supabase/supabase-js';
import { of } from 'rxjs';
import { SupabaseService } from '../app/core/supabase.service';

export type Op = 'select' | 'insert' | 'update' | 'upsert' | 'delete' | 'rpc' | 'invoke';

/** Un appel enregistré : `from(table).<op>(payload).eq(...)`, `rpc(name)` ou `functions.invoke(name)`. */
export interface FakeCall {
  target: string;
  op: Op;
  payload?: unknown;
  filters: [method: string, column: string, value: unknown][];
  returning?: string;
}

export interface FakeResult {
  data: unknown;
  error: unknown;
}

export type Responder = (call: FakeCall) => FakeResult | undefined;

type RealtimeHandler = (payload: { eventType: string; new: unknown; old: unknown }) => void;

class FakeQuery implements PromiseLike<FakeResult> {
  private hasOp = false;
  readonly call: FakeCall;

  constructor(
    private readonly fake: FakeSupabase,
    target: string,
  ) {
    this.call = { target, op: 'select', filters: [] };
  }

  select(columns = '*'): this {
    if (this.hasOp) this.call.returning = columns;
    else this.setOp('select', undefined);
    return this;
  }
  insert(payload: unknown): this {
    return this.setOp('insert', payload);
  }
  update(payload: unknown): this {
    return this.setOp('update', payload);
  }
  upsert(payload: unknown): this {
    return this.setOp('upsert', payload);
  }
  delete(): this {
    return this.setOp('delete', undefined);
  }
  eq(column: string, value: unknown): this {
    this.call.filters.push(['eq', column, value]);
    return this;
  }
  order(column: string): this {
    this.call.filters.push(['order', column, true]);
    return this;
  }
  gte(column: string, value: unknown): this {
    this.call.filters.push(['gte', column, value]);
    return this;
  }

  then<R1 = FakeResult, R2 = never>(
    onfulfilled?: ((value: FakeResult) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: unknown) => R2 | PromiseLike<R2>) | null,
  ): PromiseLike<R1 | R2> {
    return Promise.resolve(this.fake.resolve(this.call)).then(onfulfilled, onrejected);
  }

  private setOp(op: Op, payload: unknown): this {
    this.hasOp = true;
    this.call.op = op;
    this.call.payload = payload;
    return this;
  }
}

/**
 * Faux client Supabase : enregistre chaque appel dans `calls` et répond via `respond`
 * (par défaut `{ data: null, error: null }`). Permet aussi de simuler un événement Realtime.
 */
export class FakeSupabase {
  readonly calls: FakeCall[] = [];
  respond: Responder = () => undefined;
  private readonly realtime: { table: string; event: string; handler: RealtimeHandler }[] = [];
  readonly removedChannels: unknown[] = [];

  readonly client = {
    from: (table: string) => new FakeQuery(this, table),
    rpc: (name: string, args: unknown) => this.resolve({ target: `rpc:${name}`, op: 'rpc', payload: args, filters: [] }),
    functions: {
      invoke: (name: string, options?: { body?: unknown }) =>
        this.resolve({ target: `fn:${name}`, op: 'invoke', payload: options?.body, filters: [] }),
    },
    channel: (name: string) => {
      const channel = {
        name,
        on: (_event: string, filter: { table?: string; event?: string }, handler: RealtimeHandler) => {
          this.realtime.push({ table: filter?.table ?? 'tasks', event: filter?.event ?? '*', handler });
          return channel;
        },
        subscribe: () => channel,
      };
      return channel;
    },
    removeChannel: async (channel: unknown) => {
      this.removedChannels.push(channel);
      return 'ok';
    },
    auth: {
      getSession: async () => ({ data: { session: { user: { id: 'user-1' } } }, error: null }),
      signInAnonymously: async () => ({ data: { user: { id: 'user-1' } }, error: null }),
    },
  };

  resolve(call: FakeCall): Promise<FakeResult> {
    this.calls.push(call);
    return Promise.resolve(this.respond(call) ?? { data: null, error: null });
  }

  /** Simule un changement Realtime poussé par l'autre téléphone (table `tasks` par défaut). */
  emit(eventType: 'INSERT' | 'UPDATE' | 'DELETE', row: { new?: unknown; old?: unknown }, table = 'tasks'): void {
    for (const sub of this.realtime) {
      if (sub.table !== table || (sub.event !== '*' && sub.event !== eventType)) continue;
      sub.handler({ eventType, new: row.new ?? {}, old: row.old ?? {} });
    }
  }

  callsTo(target: string, op?: Op): FakeCall[] {
    return this.calls.filter((c) => c.target === target && (!op || c.op === op));
  }

  asService(): SupabaseService {
    return {
      client: this.client as unknown as SupabaseClient,
      enabled: true,
      ensureSession: () => Promise.resolve('user-1'),
    } as unknown as SupabaseService;
  }
}

/** SupabaseService en mode local (pas de synchro) : le comportement « sans configuration ». */
export function localSupabase(): SupabaseService {
  return {
    client: null,
    enabled: false,
    ensureSession: () => Promise.reject(new Error('Supabase non configuré')),
  } as unknown as SupabaseService;
}

/** SwPush inerte (jsdom n'a pas de Service Worker). */
export const fakeSwPush = {
  isEnabled: false,
  subscription: of(null),
  messages: of(),
  notificationClicks: of(),
  requestSubscription: () => Promise.reject(new Error('push non supporté')),
  unsubscribe: () => Promise.resolve(),
};

/** Providers communs : Supabase (faux ou local) + SwPush inerte. */
export function provideTestBackend(supabase: SupabaseService = localSupabase()): Provider[] {
  return [
    { provide: SupabaseService, useValue: supabase },
    { provide: SwPush, useValue: fakeSwPush },
  ];
}
