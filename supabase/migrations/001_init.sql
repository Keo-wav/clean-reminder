-- ════════════════════════════════════════════════════════════════════════════
-- TidyPulse — schéma initial
--   households · household_members · devices · tasks
--   + pg_cron / pg_net : appel de send-scheduled-pushes toutes les 15 minutes
-- ════════════════════════════════════════════════════════════════════════════

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- ─── Tables ─────────────────────────────────────────────────────────────────

create table public.households (
  code       text primary key check (code ~ '^[A-Z]+-[0-9]{3,4}$'),
  created_at timestamptz not null default now()
);

-- Lien session anonyme Supabase ↔ foyer : c'est ce qui permet la RLS sans compte "lourd".
create table public.household_members (
  household_code text not null references public.households(code) on delete cascade,
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  joined_at      timestamptz not null default now(),
  primary key (household_code, user_id)
);

create table public.tasks (
  id                uuid primary key default gen_random_uuid(),
  household_code    text not null references public.households(code) on delete cascade,
  title             text not null check (char_length(title) between 1 and 120),
  duration_minutes  smallint not null check (duration_minutes in (2, 5, 10)),
  frequency_days    smallint not null check (frequency_days in (7, 15, 30, 90)),
  room              text,
  last_completed_at timestamptz,
  snoozed_until     timestamptz,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now()
);
create index tasks_household_idx on public.tasks (household_code);
create index tasks_last_completed_idx on public.tasks (household_code, last_completed_at desc);

-- quiet_slots : [{ "id": "…", "days": [1,2,3,4,5], "start": "12:30", "end": "13:30" }]
--   days : 0 = dimanche … 6 = samedi ; heures locales dans `timezone`.
create table public.devices (
  id                uuid primary key,
  household_code    text not null references public.households(code) on delete cascade,
  user_id           uuid not null default auth.uid() references auth.users(id) on delete cascade,
  device_name       text not null check (char_length(device_name) between 1 and 40),
  push_subscription jsonb,
  quiet_slots       jsonb not null default '[]'::jsonb check (jsonb_typeof(quiet_slots) = 'array'),
  last_notified_at  timestamptz,
  timezone          text not null default 'Europe/Paris',
  created_at        timestamptz not null default now()
);
create index devices_household_idx on public.devices (household_code);
create index devices_push_idx on public.devices (household_code) where push_subscription is not null;

-- ─── Appartenance au foyer ──────────────────────────────────────────────────

create or replace function public.is_member(p_code text)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from household_members where household_code = p_code and user_id = auth.uid()
  );
$$;

create or replace function public.create_household(p_code text)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into households (code) values (upper(p_code)) on conflict do nothing;
  if not found then return false; end if;           -- code déjà pris : le client en regénère un
  insert into household_members (household_code, user_id) values (upper(p_code), auth.uid());
  return true;
end $$;

create or replace function public.join_household(p_code text)
returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not exists (select 1 from households where code = upper(p_code)) then return false; end if;
  insert into household_members (household_code, user_id)
    values (upper(p_code), auth.uid()) on conflict do nothing;
  return true;
end $$;

revoke all on function public.is_member(text), public.create_household(text), public.join_household(text)
  from public, anon;
grant execute on function public.is_member(text), public.create_household(text), public.join_household(text)
  to authenticated;

-- ─── Row Level Security ─────────────────────────────────────────────────────

alter table public.households        enable row level security;
alter table public.household_members enable row level security;
alter table public.tasks             enable row level security;
alter table public.devices           enable row level security;

create policy "members read household" on public.households
  for select to authenticated using (public.is_member(code));

create policy "members read members" on public.household_members
  for select to authenticated using (public.is_member(household_code));

create policy "members manage tasks" on public.tasks
  for all to authenticated
  using (public.is_member(household_code))
  with check (public.is_member(household_code));

create policy "members read devices" on public.devices
  for select to authenticated using (public.is_member(household_code));
create policy "own device insert" on public.devices
  for insert to authenticated with check (user_id = auth.uid() and public.is_member(household_code));
create policy "own device update" on public.devices
  for update to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_member(household_code));
create policy "own device delete" on public.devices
  for delete to authenticated using (user_id = auth.uid());

-- Privilèges : rien pour anon. Sur devices, `push_subscription` est écrivable par son
-- propriétaire mais jamais lisible par les clients (l'autre membre ne voit pas l'endpoint).
revoke all on public.households, public.household_members, public.tasks, public.devices from anon, authenticated;
grant select on public.households, public.household_members to authenticated;
grant select, insert, update, delete on public.tasks to authenticated;
grant select (id, household_code, user_id, device_name, quiet_slots, last_notified_at, timezone, created_at)
  on public.devices to authenticated;
grant insert (id, household_code, device_name, quiet_slots, timezone, push_subscription)
  on public.devices to authenticated;
grant update (id, household_code, device_name, quiet_slots, timezone, push_subscription)
  on public.devices to authenticated;
grant delete on public.devices to authenticated;

-- ─── Realtime : synchro instantanée des deux téléphones ─────────────────────

alter publication supabase_realtime add table public.tasks;

-- ─── Planification : send-scheduled-pushes toutes les 15 minutes ────────────
-- L'URL du projet et le secret du cron sont lus dans Supabase Vault (voir DEPLOY.md,
-- étape « Vault ») pour ne jamais être commités. Tant qu'ils ne sont pas créés,
-- le job tourne mais l'appel HTTP échoue sans effet de bord.

select cron.schedule(
  'tidypulse-send-scheduled-pushes',
  '*/15 * * * *',
  $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'tidypulse_project_url')
               || '/functions/v1/send-scheduled-pushes',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'tidypulse_cron_secret')
               ),
    body    := jsonb_build_object('triggered_at', now()),
    timeout_milliseconds := 15000
  );
  $$
);
