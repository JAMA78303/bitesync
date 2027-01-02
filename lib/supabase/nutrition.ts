import {
  NUTRIENT_LABELS,
  UK_DRVS,
  getTrafficLight,
  getTrafficLightLabel,
  isAboveUpperLimit,
  isUnderTarget,
  drvFor,
  type Person,
  type Sex,
  type TrafficLight,
} from "@/lib/nutrition/drv";
import { fetchCofidMicroRows, type MicroKey } from "@/lib/nutrition/microProfile";
import { aggregateWeeklyMicrosFromPlan, asFullWeek } from "@/lib/nutrition/weeklyMicroTotals";
import { loggedMealsForWeeklyMicros } from "@/lib/photoMeal/weekly";
import { createClient } from "@/lib/supabase/server";
import { isSkippedEntry } from "@/types";

export type NutrientResult = {
  key: string;
  label: string;
  daily_avg: number;
  unit: string;
  rni: number | null;
  upper: number | null;
  type: "hit" | "limit" | "both";
  traffic: TrafficLight;
  pct_label: string;
  /** Daily average is below the RNI (deficiency direction). */
  under_target: boolean;
  /** Daily average exceeds the safe upper limit, when one exists. */
  above_upper: boolean;
  /** True when some ingredients lacked data, so this is a known floor, not a complete total. */
  partial: boolean;
};

export type MicroAnalysis = {
  must_hit: NutrientResult[];
  must_limit: NutrientResult[];
  week_start: string;
  /** Averages are over these days, 1 to 7. */
  days_with_meals: number;
  /** Ingredients with micronutrient data / total ingredients considered. */
  covered_items: number;
  total_items: number;
};

export async function getWeeklyMicroAnalysis(
  mealPlanId: string,
  weekStartISO: string,
  /** Sex, plus age where known: some reference intakes change with age (iron for women from 50). */
  who: Sex | Person,
): Promise<MicroAnalysis | null> {
  const supabase = await createClient();

  // Skipped meals leave the micronutrient analysis too — a week's iron is
  // what was eaten, not what was scheduled. Same tolerance as everywhere else
  // for a database that predates the status columns.
  type EntryRow = { recipe_id: string | null; day_of_week: number; skipped_at?: string | null };
  const withStatus = await supabase
    .from("meal_plan_entries")
    .select("recipe_id, day_of_week, skipped_at")
    .eq("meal_plan_id", mealPlanId)
    .not("recipe_id", "is", null);
  let entries = withStatus.data as EntryRow[] | null;
  if (withStatus.error && withStatus.error.message.includes("skipped_at")) {
    const legacy = await supabase
      .from("meal_plan_entries")
      .select("recipe_id, day_of_week")
      .eq("meal_plan_id", mealPlanId)
      .not("recipe_id", "is", null);
    entries = (legacy.data ?? []) as EntryRow[];
  }

  const eaten = (entries ?? []).filter((e) => !isSkippedEntry(e));
  const recipeIds = [...new Set(eaten.map((e) => e.recipe_id).filter(Boolean).map(String))];

  // Meals logged from a photo count too: their foods are stored like a recipe's.
  const [recipeIngredients, logged] = await Promise.all([
    recipeIds.length
      ? supabase.from("recipe_ingredients").select("recipe_id, name, quantity, unit, cofid_food_name").in("recipe_id", recipeIds)
      : Promise.resolve({ data: [] as { recipe_id: string; name: string | null; quantity: number | null; unit: string | null; cofid_food_name: string | null }[] }),
    loggedMealsForWeeklyMicros(supabase, mealPlanId),
  ]);
  const ingredients = recipeIngredients.data ?? [];

  if (!ingredients.length && !logged.ingredients.length) return null;

  // Vitamins come from the same CoFID row as each ingredient's calories.
  const cofidRows = await fetchCofidMicroRows(supabase, [
    ...ingredients.map((ing) => ing.cofid_food_name),
    ...logged.ingredients.map((ing) => ing.cofid_food_name),
  ]);

  const aggregated = aggregateWeeklyMicrosFromPlan(
    [...eaten.map((e) => ({ recipe_id: String(e.recipe_id) })), ...logged.entries],
    [
      ...ingredients.map((ing) => ({
        recipe_id: String(ing.recipe_id),
        name: String(ing.name ?? ""),
        quantity: Number(ing.quantity ?? 0),
        unit: String(ing.unit ?? ""),
        cofid_food_name: ing.cofid_food_name,
      })),
      ...logged.ingredients,
    ],
    cofidRows,
  );

  if (!aggregated) return null;

  const { totalItems, coveredItems, partialKeys } = aggregated;
  const daysWithMeals = new Set([...eaten.map((e) => Number(e.day_of_week)), ...logged.days.map(Number)]).size;
  const weeklyTotals = asFullWeek(aggregated.weeklyTotals, daysWithMeals);
  const weeklyRetinolMcg = Number(weeklyTotals.retinol_mcg ?? 0);
  const microContext = { weeklyRetinolMcg };
  // A food on the plan has no figure for this nutrient, so the sum is a known floor, not
  // a complete total. Vitamin A's limit is on retinol, so that has to be known too. For
  // "must not exceed" limits, under-reporting is the dangerous direction, so a green
  // that could really be over the limit is shown as amber.
  const isPartial = (key: string) =>
    partialKeys.has(key as MicroKey) || (key === "vitamin_a_mcg" && partialKeys.has("retinol_mcg"));

  const results: NutrientResult[] = Object.keys(UK_DRVS).map((key) => {
    const drv = drvFor(key, who)!;
    const partial = isPartial(key);
    const weeklyValue = Number(weeklyTotals[key as keyof typeof weeklyTotals] ?? 0);
    const baseTraffic = getTrafficLight(key, weeklyValue, who, microContext);
    const traffic: TrafficLight =
      partial && drv.type === "limit" && baseTraffic === "green" ? "amber" : baseTraffic;
    const baseLabel = getTrafficLightLabel(key, weeklyValue, who, microContext);

    return {
      key,
      label: NUTRIENT_LABELS[key] ?? key,
      daily_avg: weeklyValue / 7,
      unit: drv.unit,
      rni: drv.rni || null,
      upper: drv.upper || null,
      type: drv.type,
      traffic,
      pct_label: partial ? `${baseLabel} · partial data` : baseLabel,
      under_target: isUnderTarget(key, weeklyValue, who),
      above_upper: isAboveUpperLimit(key, weeklyValue, who, microContext),
      partial,
    };
  });

  return {
    must_hit: results.filter((r) => r.type !== "limit"),
    must_limit: results.filter((r) => r.type === "limit"),
    week_start: weekStartISO,
    days_with_meals: daysWithMeals,
    covered_items: coveredItems,
    total_items: totalItems,
  };
}
