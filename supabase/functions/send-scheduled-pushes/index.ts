// ─────────────────────────────────────────────────────────────────────────────
// send-scheduled-pushes — appelée toutes les 15 min par pg_cron (cf. 001_init.sql).
//
// Pour chaque appareil abonné aux notifications :
//   1. l'heure locale (devices.timezone) tombe dans un de ses quiet_slots ;
//   2. il n'a pas été notifié depuis 4 h (devices.last_notified_at) ;
//   3. personne dans le foyer n'a validé de tâche depuis 2 h (anti-doublon) ;
//   4. une tâche est tirée au sort parmi le top 3 des scores d'urgence ;
//   5. un Web Push chiffré (VAPID) est envoyé avec les actions done / snooze / reroll.
// ─────────────────────────────────────────────────────────────────────────────
import { corsHeaders, json } from '../_shared/http.ts';
import { pickTask, TaskRow } from '../_shared/priority.ts';
import { buildReminder, sendPush } from '../_shared/push.ts';
import { adminClient, DeviceRow } from '../_shared/supabase.ts';
import { currentSlot, localNow, parseSlots } from '../_shared/time.ts';

const NOTIFY_COOLDOWN_MS = 4 * 60 * 60 * 1000;
const HOUSEHOLD_RECENT_DONE_MS = 2 * 60 * 60 * 1000;

type Outcome =
  | 'outside-slot'
  | 'cooldown'
  | 'household-recently-done'
  | 'no-task'
  | 'sent'
  | 'push-failed'
  | 'error';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const secret = Deno.env.get('CRON_SECRET');
  if (!secret || req.headers.get('x-cron-secret') !== secret) return json({ error: 'forbidden' }, 403);

  const db = adminClient();
  const now = new Date();

  const { data: devices, error } = await db
    .from('devices')
    .select('id, household_code, device_name, push_subscription, quiet_slots, last_notified_at, timezone')
    .not('push_subscription', 'is', null);
  if (error) return json({ error: error.message }, 500);

  // Appareils éligibles (créneau + cooldown), regroupés par foyer.
  const results: Record<string, Outcome> = {};
  const byHousehold = new Map<string, DeviceRow[]>();
  for (const d of (devices ?? []) as DeviceRow[]) {
    if (!currentSlot(parseSlots(d.quiet_slots), localNow(d.timezone, now))) {
      results[d.id] = 'outside-slot';
    } else if (d.last_notified_at && now.getTime() - new Date(d.last_notified_at).getTime() < NOTIFY_COOLDOWN_MS) {
      results[d.id] = 'cooldown';
    } else {
      byHousehold.set(d.household_code, [...(byHousehold.get(d.household_code) ?? []), d]);
    }
  }

  for (const [householdCode, eligible] of byHousehold) {
    try {
      const { data, error: tasksError } = await db.from('tasks').select('*').eq('household_code', householdCode);
      if (tasksError) throw tasksError;
      const tasks = (data ?? []) as TaskRow[];

      // Anti-doublon : une tâche validée il y a moins de 2 h dans le foyer → on laisse souffler.
      const recentlyDone = tasks.some(
        (t) => t.last_completed_at && now.getTime() - new Date(t.last_completed_at).getTime() < HOUSEHOLD_RECENT_DONE_MS,
      );
      if (recentlyDone) {
        for (const d of eligible) results[d.id] = 'household-recently-done';
        continue;
      }

      // Si les deux téléphones sont dans un créneau en même temps, ils reçoivent des tâches différentes.
      const alreadyPicked = new Set<string>();
      for (const device of eligible) {
        const task = pickTask(tasks, now, alreadyPicked);
        if (!task) {
          results[device.id] = 'no-task';
          continue;
        }
        alreadyPicked.add(task.id);
        const sent = await sendPush(db, device.id, device.push_subscription!, await buildReminder(task, device.id));
        if (sent) {
          // last_notified_task_id : sert au bonus « Réactivité » (cf. _shared/rewards.ts).
          await db
            .from('devices')
            .update({ last_notified_at: now.toISOString(), last_notified_task_id: task.id })
            .eq('id', device.id);
        }
        results[device.id] = sent ? 'sent' : 'push-failed';
      }
    } catch (e) {
      console.error('[send-scheduled-pushes]', householdCode, e);
      for (const d of eligible) results[d.id] = 'error';
    }
  }

  return json({ ok: true, at: now.toISOString(), results });
});
