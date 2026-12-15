/**
 * Configuration ChoreReminder.
 * Renseigne ces valeurs depuis ton projet Supabase (Settings → API) et ta paire de clés VAPID
 * (`npx web-push generate-vapid-keys`). Laisse-les vides pour un mode 100 % local (sans synchro).
 */
export const environment = {
  supabaseUrl: 'https://oraaaissicbofmobcqsn.supabase.co',
  supabaseAnonKey: 'sb_publishable_jpYyypCKZgow201V4rjzZw_QLKVvxnc',
  /** Clé publique VAPID (Web Push). La clé privée reste côté Supabase Edge Functions. */
  vapidPublicKey: 'BEi-M_5VZf3h-f0BeVUm8JL1kkUZI3YQbWbr34dYk-KMdkmUps3Mx1AnDEXQYTu4-I2uzHNgfsk_IzRvcdzNtn0',
} as const;
