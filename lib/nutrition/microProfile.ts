import type { SupabaseClient } from "@supabase/supabase-js";
import { correctCofidRow } from "@/lib/nutrition/cofidCorrections";
import { isBareMeatOrFishQuery, isCookedMeatRow, isPlainWaterQuery } from "@/lib/nutrition/cofidMatch";
import { cofidFreeSugarG, sugarGramsTowardFreeSugarLimit } from "@/lib/nutrition/freeSugars";
import { lookupNutrition } from "@/lib/nutrition/lookup";
import { lookupMicros, type MicroEntry } from "@/lib/nutrition/micros";
import { findWorldFood } from "@/lib/nutrition/world-foods";

/**
 * An ingredient's vitamins and minerals per 100 g, from the same place its
 * calories came from.
 *
 * The weekly vitamin check used to read a hand-typed table of about 500 foods
 * even when the ingredient's calories came from CoFID, so the two could
 * describe different foods. Over the saved recipes that table held 22–23% less
 * calcium and magnesium and 18% less iron than CoFID, and 20% more vitamin C.
 *
 * Order, for each nutrient on its own:
 *   1. the ingredient's CoFID row;
 *   2. for a food CoFID doesn't have, the sourced row in world-foods.ts;
 *   3. the hand-typed table, for a figure CoFID itself leaves out;
 *   4. null: unknown, and never counted as 0.
 */
export type MicroKey = keyof MicroEntry;
export type MicroProfile = Record<MicroKey, number | null>;

export const MICRO_KEYS: readonly MicroKey[] = [
  "vitamin_a_mcg", "retinol_mcg", "vitamin_c_mg", "vitamin_d_mcg", "vitamin_b12_mcg", "folate_mcg",
  "iron_mg", "calcium_mg", "zinc_mg", "magnesium_mg", "potassium_mg", "selenium_mcg", "iodine_mcg",
  "saturated_fat_g", "salt_g", "sugar_g",
];

/** The ones a shopper calls vitamins and minerals; a food with none of these has no data. */
const VITAMINS_AND_MINERALS = MICRO_KEYS.filter(
  (k) => k !== "saturated_fat_g" && k !== "salt_g" && k !== "sugar_g" && k !== "retinol_mcg",
);

/** Cooked weight ÷ raw weight for lean meat and poultry. Calories use the same figure. */
export const RAW_TO_COOKED_YIELD = 0.75;

/** A meat named without its cooking, whose CoFID row is a cooked one, is weighed raw. */
export function rawWeightYield(ingredientName: string, cofidFoodName: string): number {
  return isBareMeatOrFishQuery(ingredientName) && isCookedMeatRow(cofidFoodName) ? RAW_TO_COOKED_YIELD : 1;
}

/** The columns of a CoFID row this needs, per 100 g. */
export type CofidMicroRow = {
  food_code: string;
  food_name: string;
  food_group: string | null;
  vitamin_a_ug: number | null;
  retinol_ug: number | null;
  vitamin_c_mg: number | null;
  vitamin_d_ug: number | null;
  vitamin_b12_ug: number | null;
  folate_ug: number | null;
  iron_mg: number | null;
  calcium_mg: number | null;
  zinc_mg: number | null;
  magnesium_mg: number | null;
  potassium_mg: number | null;
  selenium_ug: number | null;
  iodine_ug: number | null;
  saturated_fat_g: number | null;
  sodium_mg: number | null;
  sugars_g: number | null;
};

export const COFID_MICRO_SELECT =
  "food_code,food_name,food_group,vitamin_a_ug,retinol_ug,vitamin_c_mg,vitamin_d_ug,vitamin_b12_ug,folate_ug,iron_mg,calcium_mg,zinc_mg,magnesium_mg,potassium_mg,selenium_ug,iodine_ug,saturated_fat_g,sodium_mg,sugars_g";

/** Salt is sodium × 2.5. */
const saltFromSodiumMg = (sodiumMg: number) => (sodiumMg * 2.5) / 1000;

const num = (v: number | null | undefined): number | null => (v == null || !Number.isFinite(Number(v)) ? null : Number(v));

/** Fruit, vegetables, pulses, nuts and herbs. Mushrooms are in here too and do have vitamin D. */
function isPlantRow(row: CofidMicroRow): boolean {
  const group = (row.food_group ?? "").toUpperCase();
  if (/mushroom|quorn|egg|cheese|milk|butter/i.test(row.food_name)) return false;
  return /^(?:DA|DB|DF|DG|DI|F|G|H)/.test(group);
}

/** Rows whose vitamin A is all retinol or close to it: dairy, eggs, fish, meat, butter. */
function isAnimalRow(row: CofidMicroRow): boolean {
  const group = (row.food_group ?? "").toUpperCase();
  return /^[BCJM]/.test(group) || (group.startsWith("O") && /butter|ghee|lard|dripping|cod liver/i.test(row.food_name));
}

export function microsFromCofidRow(ingredientName: string, rawRow: CofidMicroRow): MicroProfile {
  const row = correctCofidRow(rawRow);
  const hand = lookupMicros(ingredientName);
  const local = lookupNutrition(ingredientName)?.per_100g ?? null;
  const plant = isPlantRow(row);

  const vitaminA = num(row.vitamin_a_ug) ?? hand?.vitamin_a_mcg ?? null;
  // CoFID's retinol column isn't in the database yet. Vitamin A from plants is
  // carotene, which the retinol safety limit is not about.
  const retinol = num(row.retinol_ug) ?? (vitaminA == null ? null : isAnimalRow(row) ? vitaminA : 0);
  const sodium = num(row.sodium_mg);
  const sugars = num(row.sugars_g);

  return {
    vitamin_a_mcg: vitaminA,
    retinol_mcg: retinol,
    vitamin_c_mg: num(row.vitamin_c_mg) ?? hand?.vitamin_c_mg ?? null,
    // No plant food has B12, and only mushrooms have vitamin D.
    vitamin_d_mcg: num(row.vitamin_d_ug) ?? (plant ? 0 : (hand?.vitamin_d_mcg ?? null)),
    vitamin_b12_mcg: num(row.vitamin_b12_ug) ?? (plant ? 0 : (hand?.vitamin_b12_mcg ?? null)),
    folate_mcg: num(row.folate_ug) ?? hand?.folate_mcg ?? null,
    iron_mg: num(row.iron_mg) ?? hand?.iron_mg ?? null,
    calcium_mg: num(row.calcium_mg) ?? hand?.calcium_mg ?? null,
    zinc_mg: num(row.zinc_mg) ?? hand?.zinc_mg ?? null,
    magnesium_mg: num(row.magnesium_mg) ?? hand?.magnesium_mg ?? null,
    potassium_mg: num(row.potassium_mg) ?? hand?.potassium_mg ?? null,
    selenium_mcg: num(row.selenium_ug) ?? hand?.selenium_mcg ?? null,
    iodine_mcg: num(row.iodine_ug) ?? hand?.iodine_mcg ?? null,
    saturated_fat_g: num(row.saturated_fat_g) ?? num(local?.saturated_fat_g) ?? hand?.saturated_fat_g ?? null,
    salt_g:
      sodium != null ? saltFromSodiumMg(sodium) : local ? saltFromSodiumMg(local.sodium_mg) : (hand?.salt_g ?? null),
    sugar_g:
      sugars != null
        ? cofidFreeSugarG(row.food_group, row.food_name, sugars)
        : local
          ? sugarGramsTowardFreeSugarLimit(ingredientName, local.sugar_g)
          : hand
            ? sugarGramsTowardFreeSugarLimit(ingredientName, hand.sugar_g)
            : null,
  };
}

const ZERO_PROFILE = Object.fromEntries(MICRO_KEYS.map((k) => [k, 0])) as MicroProfile;

/**
 * Per 100 g, with free sugars in `sugar_g`. Null when nothing at all is known
 * about the food. `cofidRow` is the row its calories came from, if any.
 */
export function microProfile(ingredientName: string, cofidRow: CofidMicroRow | null): MicroProfile | null {
  if (cofidRow) return microsFromCofidRow(ingredientName, cofidRow);
  if (isPlainWaterQuery(ingredientName)) return ZERO_PROFILE;

  const world = findWorldFood(ingredientName);
  // A food listed there was never in the hand-typed table; a name that looks
  // close ("corn tortilla" → "flour tortilla") would be another food's figures.
  const hand = world ? null : lookupMicros(ingredientName);
  const local = world?.per_100g ?? lookupNutrition(ingredientName)?.per_100g ?? null;
  if (!world && !hand && !local) return null;

  const from = (key: MicroKey): number | null =>
    num((world?.micros as Partial<MicroEntry> | undefined)?.[key]) ?? num(hand?.[key]);
  const profile = Object.fromEntries(MICRO_KEYS.map((k) => [k, from(k)])) as MicroProfile;
  const sugars = local ? local.sugar_g : num(hand?.sugar_g);
  profile.saturated_fat_g = local ? num(local.saturated_fat_g) : profile.saturated_fat_g;
  profile.salt_g = local ? saltFromSodiumMg(local.sodium_mg) : profile.salt_g;
  profile.sugar_g = sugars == null ? null : sugarGramsTowardFreeSugarLimit(ingredientName, sugars);
  // Unknown retinol is only worrying when there is vitamin A for it to be part of.
  if (profile.retinol_mcg == null && profile.vitamin_a_mcg === 0) profile.retinol_mcg = 0;
  return profile;
}

/** True when at least one vitamin or mineral is known. */
export function hasVitaminData(profile: MicroProfile | null): boolean {
  return profile != null && VITAMINS_AND_MINERALS.some((k) => profile[k] != null);
}

/** Names per request, so the URL stays well inside the server's limit. */
const NAME_BATCH = 50;

/**
 * The CoFID rows for a set of stored row names, by name. CoFID has two names
 * used twice; the lower code is used for both, so a figure never changes
 * between visits. A failed request leaves its names out, and those
 * ingredients fall back to the hand-typed table.
 */
export async function fetchCofidMicroRows(
  supabase: SupabaseClient,
  names: Iterable<string | null | undefined>,
): Promise<Map<string, CofidMicroRow>> {
  const wanted = [...new Set([...names].filter((n): n is string => Boolean(n)))];
  // A double quote inside a name breaks the list filter, so those go one by one.
  const quoted = wanted.filter((n) => n.includes('"'));
  const plain = wanted.filter((n) => !n.includes('"'));
  const requests = [
    ...quoted.map((name) => supabase.from("cofid_foods").select(COFID_MICRO_SELECT).eq("food_name", name)),
    ...Array.from({ length: Math.ceil(plain.length / NAME_BATCH) }, (_, i) =>
      supabase
        .from("cofid_foods")
        .select(COFID_MICRO_SELECT)
        .in("food_name", plain.slice(i * NAME_BATCH, (i + 1) * NAME_BATCH)),
    ),
  ];
  const rows = new Map<string, CofidMicroRow>();
  for (const { data, error } of await Promise.all(requests)) {
    if (error) console.warn("[weekly vitamins] CoFID rows:", error.message);
    for (const row of (data ?? []) as unknown as CofidMicroRow[]) {
      const have = rows.get(row.food_name);
      if (!have || row.food_code < have.food_code) rows.set(row.food_name, row);
    }
  }
  return rows;
}
