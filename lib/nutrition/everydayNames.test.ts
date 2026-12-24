import fs from "fs";
import path from "path";
import { isBareMeatOrFishQuery, isCookedMeatRow, pickBestCofidCandidate } from "@/lib/nutrition/cofidMatch";
import { ingredientGrams } from "@/lib/nutrition/convert";
import { EVERYDAY_COFID_ROWS, everydayCofidCode, toUkFoodWords } from "@/lib/nutrition/everydayNames";
import { lookupNutrition } from "@/lib/nutrition/lookup";
import { NUTRITION_DB } from "@/lib/nutrition/nutrition-db";
import { matchPieceWeight } from "@/lib/nutrition/pieceWeights";
import { findWorldFood, WORLD_FOODS } from "@/lib/nutrition/world-foods";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function eq<T>(actual: T, expected: T, label: string): void {
  assert(actual === expected, `${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

// Every code points at the row it says it does, in the CoFID import itself.
const importDir = path.join(__dirname, "../../sql/cofid_import");
const rowName = new Map<string, string>();
for (const file of fs.readdirSync(importDir).filter((f) => /^part_\d+\.sql$/.test(f))) {
  for (const m of fs.readFileSync(path.join(importDir, file), "utf8").matchAll(/^ {2}\('([\d-]+)', '((?:[^']|'')*)'/gm)) {
    rowName.set(m[1], m[2].replace(/''/g, "'"));
  }
}
assert(rowName.size > 2800, `read only ${rowName.size} CoFID rows from the import`);
for (const { code, row } of EVERYDAY_COFID_ROWS) eq(rowName.get(code), row, `CoFID ${code}`);

// Every listed name finds its own row, and no name is in both lists.
for (const { code, names } of EVERYDAY_COFID_ROWS) {
  for (const name of names) {
    eq(everydayCofidCode(name), code, `everyday name "${name}"`);
    assert(!findWorldFood(name), `"${name}" is in both everydayNames and world-foods`);
  }
}
for (const food of WORLD_FOODS) {
  for (const name of [food.name, ...food.aliases]) eq(findWorldFood(name)?.name, food.name, `world food "${name}"`);
  eq(lookupNutrition(food.name)?.per_100g.calories, food.per_100g.calories, `${food.name} in the local table`);
  assert(food.source.length > 10, `${food.name} has no source`);
  // Energy agrees with the macros (4/4/9, fibre 2), as tableEnergy.test.ts asks of the older rows.
  const p = food.per_100g;
  const worked = 4 * p.protein_g + 4 * p.carbs_g + 9 * p.fat_g + 2 * p.fibre_g;
  // Sweeteners' bulking agents carry carbohydrate the body doesn't use.
  if (!/sweetener|glass noodles|konjac/i.test(food.name)) {
    assert(
      Math.abs(worked - p.calories) <= Math.max(15, p.calories * 0.12),
      `${food.name}: ${p.calories} kcal, but its macros come to ${Math.round(worked)}`,
    );
  }
  assert(p.sugar_g <= p.carbs_g + 0.6, `${food.name}: more sugar than carbohydrate`);
  assert(p.saturated_fat_g <= p.fat_g + 0.1, `${food.name}: more saturated fat than fat`);
}
// A replaced row must not still be in the table under another of the food's names.
for (const entry of NUTRITION_DB) {
  const world = findWorldFood(entry.name);
  assert(!world || world.name === entry.name, `old row "${entry.name}" duplicates world food "${world?.name}"`);
}

// Word swaps.
for (const [from, to] of [
  ["eggplant", "aubergine"],
  ["zucchini", "courgette"],
  ["arugula", "rocket"],
  ["green chilies", "green chillies"],
  ["pink lady apple", "apple"],
  ["napa cabbage", "chinese cabbage"],
  ["pita bread", "pitta bread"],
  ["sweet corn", "sweetcorn"],
  ["sweet peas", "peas"],
  ["sweet cherries", "cherries"],
] as const) {
  eq(toUkFoodWords(from), to, `toUkFoodWords("${from}")`);
}
// Words that only look American: the food must not change.
for (const same of ["prawn crackers", "shrimp paste", "pepper", "cornbread", "eggs", "chilli con carne", "sweet potato", "sweet chilli sauce", "sweetcorn"]) {
  eq(toUkFoodWords(same), same, `toUkFoodWords("${same}") leaves it alone`);
}

// The wrong foods this fixed, by name → CoFID code, or the world food.
for (const [name, code] of [
  ["gin", "17-247"],
  ["boneless skinless chicken breasts", "18-323"],
  ["hard boiled eggs", "12-940"],
  ["burger bun", "11-1006"],
  ["tamari", "17-721"],
  ["parmesan cheese grated", "12-526"],
  ["sweet potatoes", null],
  ["polenta", "11-011"],
  ["cooked polenta", "11-905"],
  ["tomatoes", "13-517"],
  ["rice", "11-861"],
] as const) {
  if (code) eq(everydayCofidCode(name), code, `"${name}"`);
}
// Rewriting "sweet onion" to "onion" gave bare "onion" that entry's row and moved 50 saved recipes.
eq(everydayCofidCode("onion"), null, `"onion"`);
// Potatoes, white and sweet. One for baking is weighed raw, like any other; a
// baked or jacket potato is weighed cooked. "baking potato" took "Sweet potato, baked".
for (const [code, potatoes] of [
  ["13-490", ["potatoes", "baking potato", "baking potatoes", "large baking potato", "large baking potatoes", "Maris Piper potato", "King Edward potatoes", "russet potato", "Idaho potatoes", "Désirée potatoes", "rooster potatoes"]],
  ["13-491", ["baked potato", "baked potatoes", "large baked potato", "jacket potato", "jacket potatoes"]],
  ["13-495", ["new potatoes", "waxy potatoes", "anya potatoes"]],
  ["13-533", ["potato waffles", "frozen potato waffles"]],
  ["13-534", ["sautéed potatoes", "oven roasted potatoes"]],
  ["13-646", ["sweet potato", "sweet potatoes", "large sweet potato", "baking sweet potatoes", "sweet baking potato", "cooked sweet potato", "mashed sweet potatoes"]],
  ["13-672", ["baked sweet potato", "baked sweet potatoes", "roasted sweet potato", "roast sweet potatoes", "sweet jacket potato"]],
] as const) {
  for (const name of potatoes) eq(everydayCofidCode(name), code, `"${name}"`);
}
eq(findWorldFood("corn tortillas")?.name, "corn tortilla", "corn tortillas");
eq(findWorldFood("sour cream")?.name, "soured cream", "sour cream");
eq(findWorldFood("sour cream and onion crisps"), null, "only whole names match");

// A vegetarian sausage isn't raw meat, so it keeps its full weight.
assert(isBareMeatOrFishQuery("vegan sausages"), "sausages are a meat word");
assert(!isCookedMeatRow("Sausages, vegetarian, baked/grilled"), "vegetarian sausages take no cooking loss");
assert(isCookedMeatRow("Chicken, breast, grilled without skin, meat only"), "grilled chicken does");

// One piece of these counted as another food.
eq(matchPieceWeight("eggplant")?.grams, 250, "one eggplant");
eq(matchPieceWeight("cherry tomatoes")?.grams, 17, "one cherry tomato");
assert(matchPieceWeight("pineapple")?.grams !== matchPieceWeight("apple")?.grams, "a pineapple is not an apple");
eq(matchPieceWeight("black peppercorns"), null, "a peppercorn is not a pepper");
eq(ingredientGrams(1, "pinch", null, "salt"), 0.4, "a pinch has a weight");

// "Raw" says what a bare meat name already means. "Raw chicken" took chicken skin, 474 kcal.
assert(isBareMeatOrFishQuery("raw chicken breast"), "raw chicken breast is a bare name");
eq(pickBestCofidCandidate("raw chicken", [
  { food_code: "18-292", food_name: "Chicken, skin, raw", food_group: "MCA", matchKind: "fulltext" },
  { food_code: "18-488", food_name: "Chicken, meat, average, raw", food_group: "MCA", matchKind: "fulltext" },
])?.food_code, "18-488", "raw chicken is meat");

const names = EVERYDAY_COFID_ROWS.reduce((n, r) => n + r.names.length, 0);
console.log(`everydayNames.test.ts: ${names} names for ${EVERYDAY_COFID_ROWS.length} CoFID rows, ${WORLD_FOODS.length} foods CoFID lacks`);
