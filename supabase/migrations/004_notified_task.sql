-- ════════════════════════════════════════════════════════════════════════════
-- CeCe — bonus « Réactivité » : mémorise QUELLE tâche a été notifiée à l'appareil.
--
--   devices.last_notified_task_id : renseigné avec last_notified_at à chaque push
--   (send-scheduled-pushes, reroll) ; remis à null quand la tâche est faite ou
--   reportée, pour qu'une même notification ne donne le bonus qu'une fois.
--   last_notified_at n'est jamais effacé : il pilote le cooldown de 4 h des pushs.
--
-- Rétrocompatible (colonne nullable) et idempotent.
-- ════════════════════════════════════════════════════════════════════════════

alter table public.devices
  add column if not exists last_notified_task_id uuid references public.tasks(id) on delete set null;

-- Les grants de devices sont par colonne (push_subscription reste caché) :
-- la nouvelle colonne doit être ajoutée explicitement à la lecture. Pas d'écriture
-- client : seules les Edge Functions (service_role) la modifient.
grant select (last_notified_task_id) on public.devices to authenticated;
