-- Week 2 fills itself (Dec 2026).
--
-- Every Friday a job (app/api/cron/auto-plan-week) plans next week for people
-- on a trial or Pro whose next week is still empty, so they never come back
-- to a blank week. Until now every filled week came from onboarding: nobody
-- had planned a new week themselves since 27 Sep 2026.
--
-- Run this in the Supabase SQL editor BEFORE merging the PR. Until it has
-- run, the job checks for the columns below and does nothing.

-- When the job planned this week (null for weeks people planned themselves),
-- and when they tapped "Looks good" on the "Planned for you" note.
ALTER TABLE public.meal_plans ADD COLUMN IF NOT EXISTS auto_planned_at timestamptz;
ALTER TABLE public.meal_plans ADD COLUMN IF NOT EXISTS auto_plan_seen_at timestamptz;

-- The job runs as the service role, as nobody is signed in on a Friday
-- evening. This project's service role doesn't get table privileges by
-- default (see sql/2026-06-04_service_role_recipe_grants.sql), and these
-- were missing:
--   grocery_items: the job makes the week's grocery list;
--   pantry_items: the list skips what's already in the cupboard;
--   plan_runs UPDATE: the planner logs each phase of its run.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.grocery_items TO service_role;
GRANT SELECT ON TABLE public.pantry_items TO service_role;
GRANT UPDATE ON TABLE public.plan_runs TO service_role;
