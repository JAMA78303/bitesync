import { hasVitaminData, microProfile, rawWeightYield, type CofidMicroRow } from "@/lib/nutrition/microProfile";
import { lookupMicros } from "@/lib/nutrition/micros";
import { aggregateWeeklyMicrosFromPlan } from "@/lib/nutrition/weeklyMicroTotals";

function near(actual: number | null | undefined, expected: number, label: string, tolerance = 0.01): void {
  if (actual == null || Math.abs(actual - expected) > tolerance) {
    throw new Error(`${label}: expected ${expected}, got ${actual}`);
  }
}
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function row(values: Partial<CofidMicroRow> & { food_name: string; food_group: string }): CofidMicroRow {
  return {
    food_code: "00-000",
    vitamin_a_ug: 0, retinol_ug: null, vitamin_c_mg: 0, vitamin_d_ug: 0, vitamin_b12_ug: 0, folate_ug: 0,
    iron_mg: 0, calcium_mg: 0, zinc_mg: 0, magnesium_mg: 0, potassium_mg: 0, selenium_ug: 0, iodine_ug: 0,
    saturated_fat_g: 0, sodium_mg: 0, sugars_g: 0,
    ...values,
  };
}

// The CoFID row wins over the hand-typed table, which had cooked quinoa's iron for dry quinoa.
const quinoa = row({ food_name: "Quinoa, raw", food_group: "AA", iron_mg: 7.8, magnesium_mg: 210, sodium_mg: 61, sugars_g: 6.1 });
const q = microProfile("quinoa", quinoa);
near(q?.iron_mg, 7.8, "quinoa iron from CoFID");
near(q?.salt_g, 0.1525, "salt is sodium × 2.5", 0.0001);
near(q?.sugar_g, 0, "a grain's own sugar is not free sugar");
assert(lookupMicros("quinoa")!.iron_mg !== 7.8, "the hand-typed figure differs, or this proves nothing");

// A figure CoFID leaves out comes from the hand-typed table; with no entry there, it stays unknown.
near(microProfile("salmon", row({ food_name: "Salmon, farmed, flesh only, raw", food_group: "JC", iodine_ug: null }))?.iodine_mcg,
  lookupMicros("salmon")!.iodine_mcg, "missing iodine from the hand-typed table");
const odd = microProfile("zzz unlisted cheese dish", row({ food_name: "Zzz", food_group: "MR", iodine_ug: null, iron_mg: 1 }));
assert(odd && odd.iodine_mcg === null, "unknown stays null, never 0");

// Plants have no B12, and their vitamin A is not retinol.
const carrot = microProfile("carrot", row({ food_name: "Carrots, old, raw", food_group: "DG", vitamin_a_ug: 1961, vitamin_b12_ug: null, vitamin_d_ug: null }));
near(carrot?.vitamin_b12_mcg, 0, "carrot B12");
near(carrot?.retinol_mcg, 0, "carrot retinol");
near(microProfile("butter", row({ food_name: "Butter, salted", food_group: "OA", vitamin_a_ug: 1060 }))?.retinol_mcg, 1060, "butter retinol");
near(microProfile("liver", row({ food_name: "Liver, lamb, raw", food_group: "MG", vitamin_a_ug: 17300, retinol_ug: 17000 }))?.retinol_mcg, 17000, "CoFID's own retinol when it's there");

// A food CoFID lacks uses its sourced row; what the source leaves out is unknown, not 0.
const tortilla = microProfile("corn tortillas", null);
near(tortilla?.calcium_mg, 81, "corn tortilla calcium");
assert(tortilla?.iodine_mcg === null, "USDA has no iodine, so it is unknown");
const aminos = microProfile("coconut aminos", null);
assert(aminos && !hasVitaminData(aminos), "a label with no vitamins has no vitamin data");
near(aminos.salt_g, 3.25, "…but its salt still counts");
near(aminos.sugar_g, 28.7, "…and so does its sugar");

// Water is known, and 0.
assert(hasVitaminData(microProfile("water", null)), "water is covered");
assert(microProfile("zzzz not a food", null) === null, "an unknown name has no profile");

// Bare meat is weighed raw; on a cooked row it keeps 75% of its weight, as its calories do.
const grilled = row({ food_name: "Chicken, breast, grilled without skin, meat only", food_group: "MCA", zinc_mg: 0.8 });
near(rawWeightYield("chicken breast", grilled.food_name), 0.75, "raw chicken on a grilled row");
near(rawWeightYield("cooked chicken breast", grilled.food_name), 1, "cooked chicken on a grilled row");
near(rawWeightYield("salmon", "Salmon, farmed, flesh only, raw"), 1, "a raw row needs no change");

const week = (asServed: boolean, name = "chicken breast") =>
  aggregateWeeklyMicrosFromPlan(
    [{ recipe_id: "r" }, { recipe_id: "r" }],
    [{ recipe_id: "r", name, quantity: 200, unit: "g", cofid_food_name: grilled.food_name, as_served: asServed }],
    new Map([[grilled.food_name, grilled]]),
  );
near(week(false)?.weeklyTotals.zinc_mg, 0.8 * 2 * 0.75 * 2, "recipe chicken, two meals");
near(week(true)?.weeklyTotals.zinc_mg, 0.8 * 2 * 2, "photo-logged chicken is already cooked");

// "Partial" is judged for each nutrient, and a pinch of something unknown doesn't count.
const partial = (grams: number) =>
  aggregateWeeklyMicrosFromPlan(
    [{ recipe_id: "r" }],
    [
      { recipe_id: "r", name: "chicken breast", quantity: 150, unit: "g", cofid_food_name: grilled.food_name },
      { recipe_id: "r", name: "corn tortillas", quantity: grams, unit: "g" },
    ],
    new Map([[grilled.food_name, grilled]]),
  );
const some = partial(52);
assert(some != null && some.partialKeys.has("iodine_mcg") && !some.partialKeys.has("iron_mg"), "iodine partial, iron complete");
assert(!partial(2)?.partialKeys.has("iodine_mcg"), "2 g can't make a total partial");
assert(some.coveredItems === 2 && some.totalItems === 2, "both foods have vitamin data");

console.log("microProfile.test.ts: all assertions passed");
