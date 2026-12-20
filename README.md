# CeCe

*Chore Companion* — « CC », prononcé comme le prénom Cece.

PWA mobile-first (Angular 22 standalone + Signals, Tailwind CSS 4, `@angular/pwa`, Supabase) qui propose des
micro-tâches ménagères de 2 à 10 minutes à un foyer de 2 personnes, **uniquement pendant leurs créneaux creux**.

## Démarrage

```bash
npm install
npm start          # dev (le Service Worker est désactivé en dev)
npm run build      # build de prod → dist/tidypulse/browser
npx http-server dist/tidypulse/browser -p 8080   # tester la PWA / le SW en local
```

Sans configuration Supabase, l'app tourne en **mode local** (pas de synchro, pas de push).

## Tests (Jest)

```bash
npm test                # 138 tests unitaires + intégration
npm run test:watch
npm run test:coverage   # rapport HTML dans coverage/
```

- **Unitaires** (`*.spec.ts` à côté du code) : algorithme d'urgence, créneaux 24 h, i18n, services
  (`HouseholdService`, `TaskStore`, `PushService`) et composants.
- **Intégration** (`src/app/integration/`) : l'app complète (routes, gardes, services réels) sur un faux backend :
  onboarding, cycle de vie d'une tâche, switch FR/EN, synchro foyer via Supabase Realtime.
- `src/testing/` : faux client Supabase (enregistre les appels, simule Realtime), fixtures, helpers DOM.
  Aucun test n'appelle le vrai projet Supabase.

## Architecture

| Fichier | Rôle |
| --- | --- |
| `src/app/core/household.service.ts` | Création / jonction de foyer (code `APPART-482`), profil appareil, créneaux |
| `src/app/core/task-store.service.ts` | État des tâches (signals) + cache `localStorage` + synchro Supabase Realtime |
| `src/app/core/priority.service.ts` | Score d'urgence `jours écoulés / fréquence` (1.2 si jamais faite), tirage parmi le top 3 |
| `src/app/core/push.service.ts` | Abonnement Web Push (VAPID) via `SwPush` |
| `src/app/core/catalog.ts` | Les 25 micro-tâches de départ |
| `public/sw.js` | Service Worker : `importScripts('ngsw-worker.js')` + `push` / `notificationclick` avec 3 actions |
| `supabase/migrations/001_init.sql` | Schéma, RLS, RPC `create_household` / `join_household`, Realtime, `pg_cron` + `pg_net` |
| `supabase/functions/send-scheduled-pushes` | Cron (15 min) : créneau creux + pas de push depuis 4 h + rien validé dans le foyer depuis 2 h → push |
| `supabase/functions/notification-action` | Boutons `done` / `snooze` / `reroll` de la notification, sans ouvrir l'app |

## Déploiement

Tout est dans [DEPLOY.md](DEPLOY.md) : Supabase (`link`, `db push`, secrets, functions, Vault), clés VAPID,
hébergement HTTPS gratuit sur Vercel ou Cloudflare Pages, installation sur Android.
