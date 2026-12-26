-- ════════════════════════════════════════════════════════════════════════════
-- CeCe — pièces personnalisables par foyer et fréquence libre
--   tasks.frequency_days : 7/15/30/90 → n'importe quel entier de 1 à 365
--   households.rooms     : liste des pièces du foyer, modifiable par les membres
--   « Chambre » devient « Chambre parentale » (une « Chambre d'enfant » est ajoutée)
--
-- À appliquer AVANT de déployer l'app qui l'utilise : l'ancienne contrainte refuserait
-- une fréquence de 12 jours. Les anciens clients restent compatibles (ils ignorent rooms).
-- Idempotent : peut être rejoué sans erreur (SQL Editor puis `supabase db push`).
-- ════════════════════════════════════════════════════════════════════════════

-- ─── Fréquence : 1 à 365 jours ──────────────────────────────────────────────
-- La contrainte inline de 001 n'a pas de nom explicite : on supprime toute contrainte
-- check portant sur frequency_days, puis on pose la nouvelle sous un nom fixe.

do $$
declare
  c record;
begin
  for c in
    select con.conname
    from pg_constraint con
    join pg_attribute att on att.attrelid = con.conrelid and att.attnum = any (con.conkey)
    where con.conrelid = 'public.tasks'::regclass
      and con.contype = 'c'
      and att.attname = 'frequency_days'
  loop
    execute format('alter table public.tasks drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.tasks
  add constraint tasks_frequency_days_range check (frequency_days between 1 and 365);

-- ─── Pièces du foyer ────────────────────────────────────────────────────────
-- Les pièces par défaut sont stockées par leur clé française (traduites à l'affichage).
-- Les pièces créées par les membres sont du texte libre, affiché tel quel.

alter table public.households
  add column if not exists rooms text[] not null default array[
    'Cuisine', 'Salle de bain', 'Toilettes', 'Salon',
    'Chambre parentale', 'Chambre d''enfant', 'Entrée', 'Toute la maison'
  ]::text[];

alter table public.households drop constraint if exists households_rooms_max;
alter table public.households
  add constraint households_rooms_max check (cardinality(rooms) <= 30);

update public.tasks set room = 'Chambre parentale' where room = 'Chambre';

-- ─── Privilèges ─────────────────────────────────────────────────────────────
-- La policy « members update household goal » (003) autorise déjà l'update par les
-- membres ; ce grant ajoute la colonne rooms aux deux colonnes déjà modifiables.

grant update (rooms) on public.households to authenticated;

-- ─── Realtime : les pièces ajoutées apparaissent sur l'autre téléphone ──────

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'households'
  ) then
    alter publication supabase_realtime add table public.households;
  end if;
end $$;
