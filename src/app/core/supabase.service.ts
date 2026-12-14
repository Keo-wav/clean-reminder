import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';

/**
 * Client Supabase unique. Authentification "invisible" : chaque appareil obtient une session
 * anonyme (Auth → Anonymous sign-ins doit être activé), l'appartenance au foyer est vérifiée par RLS.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseService {
  readonly client: SupabaseClient | null =
    environment.supabaseUrl && environment.supabaseAnonKey
      ? createClient(environment.supabaseUrl, environment.supabaseAnonKey, {
          auth: { persistSession: true, autoRefreshToken: true, storageKey: 'tidypulse.auth' },
        })
      : null;

  readonly enabled = this.client !== null;

  private session: Promise<string> | null = null;

  /** Garantit une session (anonyme) et renvoie l'id utilisateur. */
  ensureSession(): Promise<string> {
    const client = this.client;
    if (!client) return Promise.reject(new Error('Supabase non configuré'));
    this.session ??= (async () => {
      const { data } = await client.auth.getSession();
      if (data.session) return data.session.user.id;
      const { data: signIn, error } = await client.auth.signInAnonymously();
      if (error || !signIn.user) throw error ?? new Error('Connexion anonyme impossible');
      return signIn.user.id;
    })().catch((e: unknown) => {
      this.session = null;
      throw e;
    });
    return this.session;
  }
}
