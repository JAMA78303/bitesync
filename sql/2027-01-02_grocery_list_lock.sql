-- Two changes to the same week at once (two phones, or two tabs) each read the
-- grocery list before the other had saved, and both added what was missing: the
-- food doubled. These two functions let the app save a list only if nothing it
-- was worked out from has changed since (lib/supabase/grocery.ts).
--
-- grocery_list_state: one short fingerprint of what a week's list depends on:
-- its meals, their ingredients, the days and meals it's for, and the list's own
-- rows with their ticks. Items people typed in are left out, as the app never
-- changes those.
--
-- apply_grocery_changes: under a lock on the plan, checks the fingerprint is
-- still the one the app started from. If so it saves everything together and
-- returns true. If not it changes nothing and returns false, and the app works
-- the list out again.
--
-- Run after 2027-01-01_grocery_sync.sql, which adds two of the columns. Changes
-- no rows, and is safe to run more than once. The app works without it, as it
-- did before. To undo: DROP FUNCTION for both.

CREATE OR REPLACE FUNCTION public.grocery_list_state(p_meal_plan_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT md5(jsonb_build_array(
    (SELECT jsonb_build_array(p.grocery_scope_days, p.grocery_scope_meals)
       FROM meal_plans p WHERE p.id = p_meal_plan_id),
    (SELECT jsonb_agg(jsonb_build_array(e.id, e.recipe_id, e.day_of_week, e.meal_type) ORDER BY e.id)
       FROM meal_plan_entries e WHERE e.meal_plan_id = p_meal_plan_id),
    (SELECT jsonb_agg(jsonb_build_array(i.id, i.recipe_id, i.name, i.quantity, i.unit) ORDER BY i.id)
       FROM recipe_ingredients i
      WHERE i.recipe_id IN (SELECT e.recipe_id FROM meal_plan_entries e WHERE e.meal_plan_id = p_meal_plan_id)),
    (SELECT jsonb_agg(jsonb_build_array(g.id, g.name, g.quantity, g.unit, g.is_checked, g.archived_at, g.removed_by_user) ORDER BY g.id)
       FROM grocery_items g
      WHERE g.meal_plan_id = p_meal_plan_id
        AND NOT COALESCE(g.is_manual, false)
        AND (g.archived_at IS NULL OR g.removed_by_user IS NOT NULL))
  )::text);
$$;

CREATE OR REPLACE FUNCTION public.apply_grocery_changes(
  p_meal_plan_id uuid,
  p_state text,
  p_add jsonb,
  p_remove uuid[],
  -- Only when they ask for a new list: {"days": [0, 1] or null, "meals": ["dinner"] or null}.
  p_scope jsonb DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  -- One save at a time for each plan. Adding meals to it isn't held up.
  PERFORM 1 FROM meal_plans WHERE id = p_meal_plan_id FOR NO KEY UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'meal plan not found';
  END IF;
  -- A tick or a removal on these rows now waits for this to finish.
  PERFORM 1 FROM grocery_items
    WHERE meal_plan_id = p_meal_plan_id AND id = ANY (p_remove)
    ORDER BY id
    FOR UPDATE;

  IF grocery_list_state(p_meal_plan_id) IS DISTINCT FROM p_state THEN
    RETURN false;
  END IF;

  UPDATE grocery_items
  SET archived_at = now(), removed_by_user = false
  WHERE meal_plan_id = p_meal_plan_id
    AND id = ANY (p_remove)
    AND NOT COALESCE(is_manual, false);

  INSERT INTO grocery_items (meal_plan_id, name, quantity, unit, is_checked, is_manual)
  SELECT p_meal_plan_id, item->>'name', COALESCE((item->>'quantity')::numeric, 0), COALESCE(item->>'unit', ''), false, false
  FROM jsonb_array_elements(p_add) AS item;

  IF p_scope IS NOT NULL THEN
    -- A new list is a fresh start for items they'd taken off the last one.
    UPDATE grocery_items SET removed_by_user = NULL
    WHERE meal_plan_id = p_meal_plan_id AND removed_by_user;
    UPDATE meal_plans
    SET grocery_scope_days = CASE WHEN jsonb_typeof(p_scope->'days') = 'array'
          THEN ARRAY(SELECT d::int FROM jsonb_array_elements_text(p_scope->'days') AS d) END,
        grocery_scope_meals = CASE WHEN jsonb_typeof(p_scope->'meals') = 'array'
          THEN ARRAY(SELECT jsonb_array_elements_text(p_scope->'meals')) END
    WHERE id = p_meal_plan_id;
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.grocery_list_state(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.apply_grocery_changes(uuid, text, jsonb, uuid[], jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.grocery_list_state(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.apply_grocery_changes(uuid, text, jsonb, uuid[], jsonb) TO authenticated, service_role;
