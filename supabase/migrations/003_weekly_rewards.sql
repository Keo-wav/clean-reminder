-- ════════════════════════════════════════════════════════════════════════════
-- CeCe — gamification hebdomadaire (préparation du schéma)
--   tasks.effort_points · households.weekly_goal_points / current_reward_label
--   + table task_completions (historique des tâches faites et des points)
--
-- Rétrocompatible : uniquement des ajouts, avec des valeurs par défaut. Les clients
-- et Edge Functions actuels continuent de fonctionner sans modification.
-- Idempotent : peut être rejoué sans erreur (SQL Editor puis `supabase db push`).
-- ════════════════════════════════════════════════════════════════════════════

-- ─── Colonnes ajoutées ──────────────────────────────────────────────────────

alter table public.tasks
  add column if not exists effort_points integer not null default 1
    check (effort_points between 1 and 3);

alter table public.households
  add column if not exists weekly_goal_points integer not null default 15
    check (weekly_goal_points > 0),
  add column if not exists current_reward_label text;

-- ─── Historique des tâches faites ───────────────────────────────────────────
-- households a pour clé primaire `code` (pas d'id uuid) : comme tasks et devices,
-- la table référence le foyer par `household_code`.
-- task_title est copié au moment de la complétion pour survivre à la suppression
-- de la tâche (task_id passe alors à null).

create table if not exists public.task_completions (
  id             uuid primary key default gen_random_uuid(),
  household_code text not null references public.households(code) on delete cascade,
  task_id        uuid references public.tasks(id) on delete set null,
  task_title     text not null,
  completed_by   text,
  base_points    integer not null default 1,
  bonus_points   integer not null default 0,
  completed_at   timestamptz not null default now()
);

create index if not exists task_completions_household_idx
  on public.task_completions (household_code, completed_at desc);

-- ─── Row Level Security ─────────────────────────────────────────────────────
-- `create policy` n'a pas de `if not exists` : drop + create pour rester idempotent.

alter table public.task_completions enable row level security;

-- Historique : lecture, ajout et suppression (annuler une complétion) par les membres.
-- Pas d'update : on ne réécrit pas les points d'une complétion passée.
drop policy if exists "members read completions" on public.task_completions;
create policy "members read completions" on public.task_completions
  for select to authenticated using (public.is_member(household_code));

drop policy if exists "members insert completions" on public.task_completions;
create policy "members insert completions" on public.task_completions
  for insert to authenticated with check (public.is_member(household_code));

drop policy if exists "members delete completions" on public.task_completions;
create policy "members delete completions" on public.task_completions
  for delete to authenticated using (public.is_member(household_code));

-- Foyer : jusqu'ici en lecture seule pour les clients. Les membres peuvent désormais
-- modifier l'objectif et la récompense, et uniquement ces deux colonnes (grant ci-dessous).
drop policy if exists "members update household goal" on public.households;
create policy "members update household goal" on public.households
  for update to authenticated
  using (public.is_member(code))
  with check (public.is_member(code));

-- ─── Privilèges ─────────────────────────────────────────────────────────────
-- Rien pour anon. tasks.effort_points est couvert par le grant de table existant (001).

revoke all on public.task_completions from anon, authenticated;
grant select, insert, delete on public.task_completions to authenticated;
grant all on public.task_completions to service_role;

grant update (weekly_goal_points, current_reward_label) on public.households to authenticated;

-- ─── Realtime : les deux téléphones voient les points en direct ─────────────

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'task_completions'
  ) then
    alter publication supabase_realtime add table public.task_completions;
  end if;
end $$;
