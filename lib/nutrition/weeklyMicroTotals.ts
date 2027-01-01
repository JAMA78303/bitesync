import { ingredientGrams } from "@/lib/nutrition/convert";
import { lookupNutrition } from "@/lib/nutrition/lookup";
import {
  hasVitaminData,
  microProfile,
  MICRO_KEYS,
  rawWeightYield,
  type CofidMicroRow,
  type MicroKey,
} from "@/lib/nutrition/microProfile";
import type { MicroEntry } from "@/lib/nutrition/micros";
import { lookupOmega } from "@/lib/nutrition/omega-values";

export type WeeklyMicroPlanEntry = {
  recipe_id: string;
};

export type WeeklyMicroRecipeIngredient = {
  recipe_id: string;
  name: string;
  quantity: number;
  unit: string;
  /** The CoFID row its calories came from, as stored with the ingredient. */
  cofid_food_name?: string | null;
  /** Weighed as served (a photo-logged meal), so no raw-to-cooked adjustment. */
  as_served?: boolean;
};

/** An unknown figure for this much or less of a food (a pinch of spice) can't change a target. */
const TRACE_G = 5;

/**
 * Omega is tracked separately from MicroEntry, with its own coverage.
 *
 * Its food table is far smaller than the micronutrient one, so folding it in
 * would let an unmeasured food count as zero and read as a deficiency. Callers
 * should suppress the figure entirely when coverage is too thin to mean anything.
 */
export type WeeklyOmegaAggregate = {
  omega_3_g: number;
  omega_6_g: number;
  /** Ingredient instances with a known omega value. */
  coveredItems: number;
  totalItems: number;
};

export type WeeklyMicroAggregate = {
  weeklyTotals: MicroEntry;
  totalItems: number;
  coveredItems: number;
  /**
   * Nutrients at least one food on the plan has no figure for, so the total is
   * a floor. Judged for each nutrient: CoFID may know a food's iron and not its
   * iodine.
   */
  partialKeys: ReadonlySet<MicroKey>;
  /** Null when nothing on the plan has a measured omega value. */
  omega: WeeklyOmegaAggregate | null;
};

/** Sum micronutrients for a week, scaling each recipe by how often it appears on the plan. */
export function aggregateWeeklyMicrosFromPlan(
  entries: WeeklyMicroPlanEntry[],
  ingredients: WeeklyMicroRecipeIngredient[],
  /** CoFID rows by name; see fetchCofidMicroRows. */
  cofidRows: ReadonlyMap<string, CofidMicroRow> = new Map(),
): WeeklyMicroAggregate | null {
  if (!entries.length || !ingredients.length) return null;

  const entryCounts = new Map<string, number>();
  for (const entry of entries) {
    const id = String(entry.recipe_id ?? "").trim();
    if (!id) continue;
    entryCounts.set(id, (entryCounts.get(id) ?? 0) + 1);
  }
  if (!entryCounts.size) return null;

  let totalItems = 0;
  let coveredItems = 0;
  let omega3 = 0;
  let omega6 = 0;
  let omegaCovered = 0;
  const weeklyTotals = Object.fromEntries(MICRO_KEYS.map((k) => [k, 0])) as Required<MicroEntry>;
  const partialKeys = new Set<MicroKey>();

  for (const ing of ingredients) {
    const recipeId = String(ing.recipe_id ?? "").trim();
    const times = entryCounts.get(recipeId) ?? 0;
    if (!times) continue;

    const name = String(ing.name ?? "");
    const grams = ingredientGrams(
      Number(ing.quantity ?? 0),
      String(ing.unit ?? ""),
      lookupNutrition(name),
      name,
    );
    if (!grams) continue;

    totalItems += times;

    // Independent of the micro lookup: a food can have omega data without a full
    // micronutrient row, and vice versa.
    const omega = lookupOmega(name);
    if (omega) {
      const scale = (grams * times) / 100;
      omega3 += omega.omega_3_g * scale;
      omega6 += omega.omega_6_g * scale;
      omegaCovered += times;
    }

    const row = ing.cofid_food_name ? (cofidRows.get(ing.cofid_food_name) ?? null) : null;
    const profile = microProfile(name, row);
    if (hasVitaminData(profile)) coveredItems += times;

    const eatenGrams = row && !ing.as_served ? grams * rawWeightYield(name, row.food_name) : grams;
    for (const key of MICRO_KEYS) {
      const per100 = profile?.[key] ?? null;
      if (per100 != null) weeklyTotals[key] += (per100 * eatenGrams * times) / 100;
      else if (grams > TRACE_G) partialKeys.add(key);
    }
  }

  if (!coveredItems) return null;

  return {
    weeklyTotals,
    totalItems,
    coveredItems,
    partialKeys,
    omega: omegaCovered
      ? {
          omega_3_g: Math.round(omega3 * 100) / 100,
          omega_6_g: Math.round(omega6 * 100) / 100,
          coveredItems: omegaCovered,
          totalItems,
        }
      : null,
  };
}

/**
 * Totals for the days with meals, as they would be over a whole week.
 *
 * The weekly check divides by 7, so a plan that starts on a Tuesday, or has
 * only Saturday and Sunday in it, read as low in everything. Scaled up first,
 * the average is per day with meals, like the protein average on Today. A full
 * week is unchanged.
 */
export function asFullWeek<T extends MicroEntry>(totals: T, daysWithMeals: number): T {
  if (daysWithMeals <= 0 || daysWithMeals >= 7) return totals;
  return Object.fromEntries(
    Object.entries(totals).map(([key, value]) => [key, typeof value === "number" ? (value * 7) / daysWithMeals : value]),
  ) as T;
}
