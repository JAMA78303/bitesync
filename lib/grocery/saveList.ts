import type { SupabaseClient } from "@supabase/supabase-js";
import type { GroceryListChanges } from "@/lib/grocery/syncList";
import type { MealType } from "@/types";

/**
 * Saving a grocery list when something else may be changing the same week.
 *
 * Two phones on one account each read the list before the other had saved, and
 * both added the missing food, so it doubled. Now the list is only saved if
 * nothing it was worked out from has changed since, which the database checks
 * under a lock (sql/2027-01-02_grocery_list_lock.sql). If something has, it is
 * worked out again from the start.
 */

/** Days and meals a list is for. null means all of them. */
export type GroceryScope = { days: number[] | null; meals: MealType[] | null };

/** Each retry means another change got in first, so this is far more than two or three phones need. */
const MAX_TRIES = 8;
const PAUSE_MS = 40;

/**
 * A fingerprint of the week, to take before reading anything else. null when
 * the database doesn't have the functions yet.
 */
export async function groceryListState(supabase: SupabaseClient, mealPlanId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc("grocery_list_state", { p_meal_plan_id: mealPlanId });
  if (!error) return String(data);
  // PostgREST's and Postgres's "no such function".
  if (error.code === "PGRST202" || error.code === "42883") return null;
  throw new Error(error.message);
}

/** Saves everything together, or nothing: false means the week changed after `state` was taken. */
export async function saveGroceryChanges(
  supabase: SupabaseClient,
  mealPlanId: string,
  state: string,
  changes: GroceryListChanges,
  scope?: GroceryScope,
): Promise<boolean> {
  const { data, error } = await supabase.rpc("apply_grocery_changes", {
    p_meal_plan_id: mealPlanId,
    p_state: state,
    p_add: changes.add.map(({ name, quantity, unit }) => ({ name, quantity, unit })),
    p_remove: changes.remove,
    p_scope: scope ?? null,
  });
  if (error) throw new Error(error.message);
  return data === true;
}

/** Runs `attempt` until it isn't "stale": until nothing changed between its reading and its saving. */
export async function untilCurrent<T>(attempt: () => Promise<T | "stale">): Promise<T> {
  for (let tries = 1; tries <= MAX_TRIES; tries++) {
    const result = await attempt();
    if (result !== "stale") return result as T;
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS * tries * (0.5 + Math.random())));
  }
  throw new Error(`the week kept changing (${MAX_TRIES} tries)`);
}
