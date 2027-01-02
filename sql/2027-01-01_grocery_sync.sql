-- Grocery lists that follow their plan (lib/supabase/grocery.ts, syncGroceryList).
--
-- grocery_scope_meals: the meal types a list was made for, like
-- grocery_scope_days beside it. Without it, changing a meal on a
-- "dinners only" list would bring breakfasts onto it. NULL means all.
--
-- removed_by_user: who took an item off the list. true: the person did, so the
-- next change to the plan must not put it back (also set on every row when
-- they delete the whole list). false: the plan stopped needing it. NULL: taken
-- off before this column existed, so nobody knows. It has no default on
-- purpose: old deleted lists must stay NULL, or they would come back.
--
-- The app works without these columns: a list still follows its plan, but for
-- every meal type, and removed items can come back. Safe to run more than
-- once, and before the code that uses it is live.

ALTER TABLE public.meal_plans
ADD COLUMN IF NOT EXISTS grocery_scope_meals text[];

ALTER TABLE public.grocery_items
ADD COLUMN IF NOT EXISTS removed_by_user boolean;
