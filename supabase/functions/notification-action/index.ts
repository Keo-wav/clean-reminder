// ─────────────────────────────────────────────────────────────────────────────
// notification-action — boutons de la notification Android, sans ouvrir l'app.
//
//   POST { action: 'done' | 'snooze' | 'reroll', token }            ← Service Worker
//   POST { action: 'done' | 'snooze', taskId, deviceId, alreadyApplied: true }
//        + Authorization: Bearer <JWT>                               ← application
//
//   done   → tasks.last_completed_at = now ; remplace la notification en cours
//            sur les autres téléphones du foyer (« ✓ X s'en est occupé·e »).
//   snooze → tasks.snoozed_until = now + 2 h.
//   reroll → tire une autre tâche (top 3, hors tâche courante) et envoie
//            immédiatement un nouveau push à ce téléphone.
// ─────────────────────────────────────────────────────────────────────────────
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json } from '../_shared/http.ts';
import { pickTask, TaskRow } from '../_shared/priority.ts';
import { buildReminder, sendPush } from '../_shared/push.ts';
import { adminClient, DeviceRow } from '../_shared/supabase.ts';
import { verifyActionToken } from '../_shared/token.ts';

const SNOOZE_MS = 2 * 60 * 60 * 1000;
/** Fenêtre pendant laquelle une notification envoyée est considérée « en cours ». */
const ACTIVE_NOTIFICATION_MS = 4 * 60 * 60 * 1000;

type Action = 'done' | 'snooze' | 'reroll';
interface Context {
  taskId: string;
  deviceId: string;
  householdCode: string;
}

function isAction(v: unknown): v is Action {
  return v === 'done' || v === 'snooze' || v === 'reroll';
}

/** Authentifie l'appel : jeton signé (Service Worker) ou JWT d'un membre du foyer (app). */
async function authenticate(
  db: SupabaseClient,
  req: Request,
  body: Record<string, unknown>,
): Promise<Context | null> {
  if (body.token !== undefined) {
    const claims = await verifyActionToken(body.token);
    return claims && { taskId: claims.taskId, deviceId: claims.deviceId, householdCode: claims.householdCode };
  }

  const jwt = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
  if (!jwt) return null;
  const { data: auth } = await db.auth.getUser(jwt);
  const taskId = typeof body.taskId === 'string' ? body.taskId : '';
  const deviceId = typeof body.deviceId === 'string' ? body.deviceId : '';
  if (!auth.user || !taskId || !deviceId) return null;

  const [{ data: task }, { data: device }] = await Promise.all([
    db.from('tasks').select('household_code').eq('id', taskId).maybeSingle(),
    db.from('devices').select('household_code, user_id').eq('id', deviceId).maybeSingle(),
  ]);
  if (!task || !device || device.user_id !== auth.user.id || device.household_code !== task.household_code) return null;
  return { taskId, deviceId, householdCode: task.household_code };
}

/** Remplace la notification ChoreReminder affichée sur les autres téléphones du foyer. */
async function notifyOthersDone(db: SupabaseClient, ctx: Context, taskTitle: string): Promise<void> {
  const since = Date.now() - ACTIVE_NOTIFICATION_MS;
  const { data } = await db
    .from('devices')
    .select('id, device_name, push_subscription, last_notified_at')
    .eq('household_code', ctx.householdCode);
  const devices = (data ?? []) as Pick<DeviceRow, 'id' | 'device_name' | 'push_subscription' | 'last_notified_at'>[];
  const actor = devices.find((d) => d.id === ctx.deviceId)?.device_name ?? 'Quelqu’un';
  const targets = devices.filter(
    (d) => d.id !== ctx.deviceId && d.push_subscription && d.last_notified_at && new Date(d.last_notified_at).getTime() > since,
  );
  await Promise.all(
    targets.map((d) =>
      sendPush(db, d.id, d.push_subscription!, {
        type: 'resolved',
        title: `✓ ${actor} s’en est occupé·e`,
        body: `« ${taskTitle} » est faite. Rien à faire pour l’instant !`,
      }),
    ),
  );
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'invalid json' }, 400);
  }
  const action = body.action;
  if (!isAction(action)) return json({ error: 'unknown action' }, 400);

  const db = adminClient();
  try {
    const ctx = await authenticate(db, req, body);
    if (!ctx) return json({ error: 'unauthorized' }, 401);

    const { data: task } = await db.from('tasks').select('*').eq('id', ctx.taskId).maybeSingle();
    if (!task) return json({ error: 'task not found' }, 404);
    const now = new Date();
    // L'app a déjà écrit la tâche elle-même (mise à jour optimiste) : on ne fait que prévenir.
    const alreadyApplied = body.alreadyApplied === true && body.token === undefined;

    if (action === 'done') {
      if (!alreadyApplied) {
        const { error } = await db
          .from('tasks')
          .update({ last_completed_at: now.toISOString(), snoozed_until: null })
          .eq('id', ctx.taskId);
        if (error) throw error;
      }
      await notifyOthersDone(db, ctx, task.title);
      return json({ ok: true });
    }

    if (action === 'snooze') {
      if (!alreadyApplied) {
        const { error } = await db
          .from('tasks')
          .update({ snoozed_until: new Date(now.getTime() + SNOOZE_MS).toISOString() })
          .eq('id', ctx.taskId);
        if (error) throw error;
      }
      return json({ ok: true });
    }

    // reroll : nouvelle tâche, envoyée tout de suite en push à ce téléphone.
    const [{ data: tasks }, { data: device }] = await Promise.all([
      db.from('tasks').select('*').eq('household_code', ctx.householdCode),
      db.from('devices').select('push_subscription').eq('id', ctx.deviceId).maybeSingle(),
    ]);
    const nextTask = pickTask((tasks ?? []) as TaskRow[], now, new Set([ctx.taskId]));
    if (!nextTask) return json({ ok: true, next: null, pushed: false });

    const next = await buildReminder(nextTask, ctx.deviceId);
    const pushed = device?.push_subscription
      ? await sendPush(db, ctx.deviceId, device.push_subscription, next)
      : false;
    if (pushed) await db.from('devices').update({ last_notified_at: now.toISOString() }).eq('id', ctx.deviceId);
    // `next` permet au Service Worker d'afficher la tâche lui-même si le push a échoué.
    return json({ ok: true, pushed, next });
  } catch (e) {
    console.error('[notification-action]', e);
    return json({ error: 'internal error' }, 500);
  }
});
