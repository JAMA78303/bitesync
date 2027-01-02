import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  WeeklyMicroPlanEntry,
  WeeklyMicroRecipeIngredient,
} from "@/lib/nutrition/weeklyMicroTotals";

type LoggedEntry = { meal_plan_id: string; day_of_week: number; skipped_at: string | null };

type Row = {
  id: string;
  meal_plan_entries: LoggedEntry | LoggedEntry[] | null;
  logged_meal_ingredients: { name: string | null; quantity: number | string | null; unit: string | null; cofid_food_name: string | null }[] | null;
};

/**
 * Photo-logged meals on a plan, shaped like recipe entries so the weekly
 * micronutrient check counts them with no special case. Each logged meal gets
 * the key `logged:<id>`, which can never collide with a recipe id.
 *
 * Skipped entries are left out, like skipped recipes. If the logged_meals
 * migration hasn't run, or the query fails for any other reason, this returns
 * nothing and the week is analysed exactly as before.
 */
export async function loggedMealsForWeeklyMicros(
  supabase: SupabaseClient,
  mealPlanId: string,
): Promise<{ entries: WeeklyMicroPlanEntry[]; ingredients: WeeklyMicroRecipeIngredient[]; days: number[] }> {
  const empty = { entries: [], ingredients: [], days: [] };
  const { data, error } = await supabase
    .from("logged_meals")
    .select(
      "id, meal_plan_entries!inner(meal_plan_id, day_of_week, skipped_at), logged_meal_ingredients(name, quantity, unit, cofid_food_name)",
    )
    .eq("meal_plan_entries.meal_plan_id", mealPlanId);
  if (error || !data) return empty;

  const entries: WeeklyMicroPlanEntry[] = [];
  const ingredients: WeeklyMicroRecipeIngredient[] = [];
  const days: number[] = [];
  for (const row of data as unknown as Row[]) {
    const entry = Array.isArray(row.meal_plan_entries) ? row.meal_plan_entries[0] : row.meal_plan_entries;
    if (!entry || entry.skipped_at) continue;
    const key = `logged:${row.id}`;
    entries.push({ recipe_id: key });
    days.push(entry.day_of_week);
    for (const ing of row.logged_meal_ingredients ?? []) {
      ingredients.push({
        recipe_id: key,
        name: String(ing.name ?? ""),
        quantity: Number(ing.quantity ?? 0),
        unit: String(ing.unit ?? "g"),
        cofid_food_name: ing.cofid_food_name,
        // A photo shows the cooked food on the plate.
        as_served: true,
      });
    }
  }
  return { entries, ingredients, days };
}
