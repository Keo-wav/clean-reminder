import { createClient, SupabaseClient } from 'npm:@supabase/supabase-js@2';

export const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
export const ACTION_URL = `${SUPABASE_URL}/functions/v1/notification-action`;

export function adminClient(): SupabaseClient {
  return createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface DeviceRow {
  id: string;
  household_code: string;
  device_name: string;
  push_subscription: PushSubscriptionJSON | null;
  quiet_slots: unknown;
  last_notified_at: string | null;
  timezone: string;
}

export interface PushSubscriptionJSON {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}
