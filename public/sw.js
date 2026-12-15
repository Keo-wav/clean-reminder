/* ChoreReminder Service Worker
 *
 * Étend le worker Angular (cache, mises à jour, SwPush) avec :
 *  - `push` : affiche les rappels ChoreReminder avec 3 boutons d'action Android natifs ;
 *  - `notificationclick` : exécute l'action (done / snooze / reroll) en appelant l'Edge Function
 *    `notification-action` SANS ouvrir l'interface.
 *
 * Format des payloads (envoyés par supabase/functions) :
 *   { "tidypulse": { "type": "reminder", "taskId", "title", "body", "durationMinutes", "room",
 *                    "token", "actionUrl", "actions": [{ "action": "done", "title": "C'est fait !" }, …] } }
 *   { "tidypulse": { "type": "resolved", "title", "body" } }
 * Ils n'ont pas de clé `notification`, donc ngsw ne les affiche pas lui-même (pas de doublon).
 */
importScripts('./ngsw-worker.js');

const TAG = 'tidypulse-reminder';
const ICON = './icons/icon-192x192.png';
const BADGE = './icons/badge-96x96.png';
const DEFAULT_ACTIONS = [
  { action: 'done', title: "C'est fait !" },
  { action: 'snooze', title: 'Plus tard' },
  { action: 'reroll', title: 'Autre tâche' },
];
const KNOWN_ACTIONS = new Set(DEFAULT_ACTIONS.map((a) => a.action));

function readPayload(event) {
  try {
    return event.data ? event.data.json().tidypulse : undefined;
  } catch {
    return undefined;
  }
}

function showReminder(p) {
  return self.registration.showNotification(p.title, {
    body: p.body,
    tag: TAG,
    renotify: true,
    requireInteraction: true,
    icon: ICON,
    badge: BADGE,
    vibrate: [80, 40, 80],
    actions: Array.isArray(p.actions) && p.actions.length ? p.actions : DEFAULT_ACTIONS,
    data: {
      type: 'reminder',
      token: p.token,
      taskId: p.taskId,
      actionUrl: p.actionUrl,
      url: `./todo?task=${encodeURIComponent(p.taskId)}`,
    },
  });
}

function showInfo(title, body, url = './todo') {
  return self.registration.showNotification(title, {
    body,
    tag: TAG,
    silent: true,
    icon: ICON,
    badge: BADGE,
    data: { type: 'info', url },
  });
}

async function notifyClients() {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) client.postMessage({ type: 'tidypulse:refresh' });
}

async function openApp(url) {
  const target = new URL(url, self.registration.scope).href;
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of clients) {
    if ('focus' in client) {
      await client.focus();
      if ('navigate' in client) await client.navigate(target).catch(() => undefined);
      return;
    }
  }
  await self.clients.openWindow(target);
}

async function runAction(action, data) {
  try {
    const res = await fetch(data.actionUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, token: data.token }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    await notifyClients();
    if (action === 'reroll') {
      // Le serveur a normalement déjà poussé la tâche suivante ; sinon on l'affiche nous-mêmes.
      if (!json.next) return showInfo('Tout est à jour ✨', 'Plus aucune autre micro-tâche en attente.');
      if (!json.pushed) return showReminder(json.next);
    }
  } catch (err) {
    console.error('[ChoreReminder SW]', err);
    return showInfo('Action non enregistrée', "Pas de réseau ? Ouvre ChoreReminder pour réessayer.", data.url);
  }
}

self.addEventListener('push', (event) => {
  const payload = readPayload(event);
  if (!payload) return; // laissé à ngsw (payloads { notification: … })
  if (payload.type === 'reminder') {
    event.waitUntil(showReminder(payload));
  } else if (payload.type === 'resolved') {
    // Remplace (même tag) la notification en cours sur l'autre téléphone.
    event.waitUntil(Promise.all([showInfo(payload.title, payload.body), notifyClients()]));
  }
});

self.addEventListener('notificationclick', (event) => {
  const data = event.notification.data || {};
  if (data.type !== 'reminder' && data.type !== 'info') return; // notification ngsw
  event.notification.close();
  if (data.type === 'reminder' && KNOWN_ACTIONS.has(event.action)) {
    event.waitUntil(runAction(event.action, data));
  } else {
    event.waitUntil(openApp(data.url || './todo'));
  }
});
