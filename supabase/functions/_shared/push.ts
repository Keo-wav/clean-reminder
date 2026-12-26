import webpush from 'npm:web-push@3.6.7';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { TaskRow } from './priority.ts';
import { ACTION_URL, PushSubscriptionJSON } from './supabase.ts';
import { signActionToken } from './token.ts';

webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com',
  Deno.env.get('VAPID_PUBLIC_KEY')!,
  Deno.env.get('VAPID_PRIVATE_KEY')!,
);

/** Les 3 boutons natifs Android (ids = actions acceptées par notification-action). */
export const NOTIFICATION_ACTIONS = [
  { action: 'done', title: "C'est fait !" },
  { action: 'snooze', title: 'Plus tard' },
  { action: 'reroll', title: 'Autre tâche' },
] as const;

export interface ReminderPayload {
  type: 'reminder';
  taskId: string;
  title: string;
  body: string;
  durationMinutes: number;
  room: string | null;
  token: string;
  actionUrl: string;
  actions: typeof NOTIFICATION_ACTIONS;
}

export interface ResolvedPayload {
  type: 'resolved';
  title: string;
  body: string;
}

/** « Toute la maison » n'apporte rien et intimide : seule une vraie pièce est affichée. */
const WHOLE_HOME = 'Toute la maison';

export async function buildReminder(task: TaskRow, deviceId: string): Promise<ReminderPayload> {
  const room = task.room && task.room !== WHOLE_HOME ? ` · ${task.room}` : '';
  return {
    type: 'reminder',
    taskId: task.id,
    title: task.title,
    body: `⏱ ${task.duration_minutes} min${room} — c'est le moment idéal !`,
    durationMinutes: task.duration_minutes,
    room: task.room,
    token: await signActionToken({ taskId: task.id, deviceId, householdCode: task.household_code }),
    actionUrl: ACTION_URL,
    actions: NOTIFICATION_ACTIONS,
  };
}

/**
 * Envoie un Web Push chiffré (aes128gcm, VAPID). Si l'abonnement a expiré (404/410),
 * il est effacé de l'appareil. Renvoie true si le service push l'a accepté.
 */
export async function sendPush(
  db: SupabaseClient,
  deviceId: string,
  subscription: PushSubscriptionJSON,
  payload: ReminderPayload | ResolvedPayload,
): Promise<boolean> {
  try {
    await webpush.sendNotification(subscription, JSON.stringify({ tidypulse: payload }), {
      TTL: 2 * 60 * 60,
      urgency: payload.type === 'reminder' ? 'high' : 'normal',
      topic: 'tidypulse',
    });
    return true;
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) {
      await db.from('devices').update({ push_subscription: null }).eq('id', deviceId);
    } else {
      console.error('[push] échec', deviceId, status, err);
    }
    return false;
  }
}
