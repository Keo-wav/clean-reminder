# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

CeCe (Chore Companion, "CC" spelled as the name Cece): a mobile-first PWA (Angular 22 zoneless/standalone/Signals, Tailwind CSS 4, Supabase) that suggests 2–10 minute chores to a two-person household, only during each phone's free time slots. Code comments and docs are in French.

## Commands

```bash
npm start                # dev server (the Service Worker is disabled in dev)
npm run build            # production build → dist/tidypulse/browser
npx http-server dist/tidypulse/browser -p 8080   # try the PWA / Service Worker locally

npm test                 # all Jest tests (unit + integration)
npx jest src/app/core/slots.spec.ts              # one file
npx jest src/app/core/slots.spec.ts -t "name"    # one test
npm run test:coverage
```

There is no lint script. Prettier is configured (`.prettierrc`: single quotes, width 100).

`DEPLOY.md` covers Supabase (`npx supabase db push`, secrets, `functions deploy … --no-verify-jwt`), VAPID keys and hosting. Vercel and Cloudflare Pages deploy on push; Edge Functions and migrations are deployed separately with the Supabase CLI.

## Naming: CeCe vs tidypulse

The app was renamed TidyPulse → ChoreReminder → CeCe. Each time only user-facing text, logs, comments and docs changed. Internal identifiers deliberately keep the old name and must not be renamed, because installed phones and the live backend depend on them: localStorage keys (`tidypulse.*`), Vault secrets (`tidypulse_project_url`, `tidypulse_cron_secret`), the cron job, the push payload key, the `tidypulse:refresh` message, and the `dist/tidypulse` output path. Component selectors and CSS classes use the `tp-` prefix.

## Architecture

### Client state
- `HouseholdService` owns the household code, the device profile (name, slots, timezone) and the onboarding step. `guards.ts` routes from that step: `/setup` → `/setup/profile` → `/setup/catalog` → `/todo`.
- `TaskStore` is the source of truth for tasks: a signal updated optimistically, cached in localStorage, then written to Supabase and kept in sync by Realtime. It maps snake_case rows to camelCase models. Failed writes only set `syncState` to `error`; there is no rollback or retry queue.
- `RoomStore` holds the household's rooms (`households.rooms`, migration 005), edited in the Foyer tab and synced by Realtime (UPDATE on `households`). Renaming or deleting a room also rewrites `tasks.room` for the whole household through `TaskStore.renameRoom` (deleted → `null`, shown as "Sans pièce"). The task sheet and the Tasks grouping order follow this list; a task whose room is not in it still displays.
- `RewardsStore` holds the weekly goal: `households.weekly_goal_points` / `current_reward_label` and the `task_completions` of the current ISO week, which always starts Monday 00:00 Europe/Paris (`weekly.ts`) so both phones agree. Realtime listens to INSERT filtered by household and to DELETE unfiltered (Supabase does not apply filters to DELETE). `TaskStore.markDone` generates the completion id and calls `RewardsStore.add`, so the gauge updates at once and the Realtime echo is deduplicated. Nothing loads in local mode.
- With an empty `supabaseUrl`/`supabaseAnonKey`, the app runs in **local mode** (no sync, no push). `src/environments/environment.ts` points at the live project, so running the app and creating a household writes to the real database.

### Notification flow (spans client, Service Worker and Edge Functions)
1. `pg_cron` calls `send-scheduled-pushes` every 15 min (`x-cron-secret`). A device gets a push if it is inside a quiet slot in its own timezone, was not notified in the last 4 h, and nobody in the household completed a task in the last 2 h. The notification title is the task; the body shows duration and room, except "Toute la maison" (`WHOLE_HOME` in `_shared/push.ts`), which is left out.
2. `public/sw.js` wraps Angular's worker (`importScripts('./ngsw-worker.js')`) and shows the reminder. Payloads are nested under `tidypulse` and have no `notification` key, otherwise ngsw would also display them.
3. The `done` / `snooze` / `reroll` buttons POST to `notification-action` without opening the app, authenticated by the HMAC token in the payload. Open clients then get `tidypulse:refresh` and reload tasks.
4. When a task is resolved inside the app, `TaskStore` calls the same function with the user's JWT and `alreadyApplied: true`, to clear the reminder on the other phone.

Both functions run with `verify_jwt = false` on purpose and do their own authentication.

### Logic duplicated between app and Edge Functions
Deno functions do not import from `src/`, so these pairs must be changed together:
- urgency score and top-3 random pick: `src/app/core/priority.service.ts` ↔ `supabase/functions/_shared/priority.ts`
- slot matching and `HH:mm` validation: `src/app/core/slots.ts` ↔ `supabase/functions/_shared/time.ts`
- notification actions: `_shared/push.ts` ↔ `DEFAULT_ACTIONS` in `public/sw.js`
- reactivity bonus (+1 pt if the task notified to this device is done within 30 min and not snoozed since): `src/app/core/rewards.ts` ↔ `supabase/functions/_shared/rewards.ts`. It relies on `devices.last_notified_task_id` (migration 004), set with `last_notified_at` on each push and cleared on done/snooze; `last_notified_at` itself is never cleared because it drives the 4 h cooldown. Completions are written to `task_completions` by `TaskStore.markDone` from the app, and by `notification-action` only for the notification button (token path), never both.

Jest ignores `supabase/`, so the function code has no automated tests.

### Database
Phones sign in anonymously; RLS grants access through `household_members`. Creating and joining a household go through the `create_household` / `join_household` RPCs. Column-level grants hide `devices.push_subscription` from other clients, so select explicit columns on `devices`, not `*`. `001_init.sql` is already applied: make schema changes in a new migration, and push it before deploying the app that relies on it. `tasks.frequency_days` is any integer from 1 to 365 (005); the task sheet's slider snaps to `FREQUENCY_STEPS` but keeps an off-step value until moved.

## Conventions

- **i18n:** `i18n/fr.ts` is the reference dictionary and `en.ts` is typed against it, so add keys to both. Task titles are stored as plain text in the language active when they were created; display them through `i18n.taskTitle()`, which translates starter-catalog titles and leaves custom ones alone. The stored title is the lookup key, so rewording an entry in `catalog.ts` stops it from translating for existing households. Default rooms (`DEFAULT_ROOMS`, same list as the 005 column default) are stored as their French key and translated through `dict.rooms`; rooms created by users are free text shown as is. Keep the legacy `Chambre` key in both dictionaries. Push texts are French only.
- **Time:** always 24 h, stored strictly as `"HH:mm"`. Use `tp-time-select`, not `<input type="time">`, which follows the phone's locale.
- **Colors:** use only the tokens in the `@theme` block of `src/styles.css`, not Tailwind's default palette. Pastels (`sage`, `terra`, `danger`) are for fills and borders; text needs the `-ink` variant to meet WCAG AA. `muted` text is only legible on `linen`, `surface` and `soft`. Primary buttons use `ink` text, since white on sage fails AA.
- **Version:** SemVer, in both `package.json` and `APP_VERSION` (`src/app/core/version.ts`, shown at the bottom of the Foyer tab; `version.spec.ts` checks they match). Bump it with each release to `main`: minor for a feature, patch for a fix. Still 0.x while the app is a family beta.
- **Text selection** is disabled globally; add `tp-selectable` to content users should copy.

## Tests

- Unit specs sit next to the code. `src/app/integration/` boots the real routes, guards and services through `bootApp()` (`src/testing/app-harness.ts`).
- Use `FakeSupabase` (`src/testing/fake-supabase.ts`) for backend calls: it records calls, returns canned responses via `respond`, and simulates Realtime with `emit`. Tests never reach the real project.
- Call `jest.useFakeTimers()` after rendering the component, otherwise rendering times out.
- Screens are lazy-loaded: in integration tests wait with `atUrl()` / `until()` rather than checking right after navigation.
