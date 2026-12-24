import assert from "node:assert/strict";
import { cleanTastes, FOOD_TASTES, MEAL_TASTES, tasteGroups, tastesForSlots, type TasteId } from "./tastes";
import { buildMethodStepsFromIngredients } from "@/lib/recipes/buildMethodSteps";
import { hardConstraintsFromPreferences } from "@/lib/recipes/bulkFillLibrary";
import { getIngredientDef } from "@/lib/recipes/ingredientRoles";
import { MEAL_TEMPLATES } from "@/lib/recipes/mealTemplates";
import { validateRecipeCoherence } from "@/lib/recipes/recipeCoherence";
import type { GoalMealSlot } from "@/lib/ai/goal-matched-recipe";

const diet = (...prefs: string[]) => hardConstraintsFromPreferences(prefs);
const offered = (...prefs: string[]) => tasteGroups(diet(...prefs)).flatMap((g) => g.options.map((o) => o.id));

/** The Pro starter set: four of each. */
const SLOTS: { mealSlot: GoalMealSlot }[] = (["breakfast", "lunch", "dinner", "snack"] as const).flatMap((mealSlot) =>
  Array.from({ length: 4 }, () => ({ mealSlot })),
);
const mains = (picks: TasteId[], ...prefs: string[]) => tastesForSlots(SLOTS, picks, diet(...prefs)).slice(4, 12);
const breakfasts = (picks: TasteId[], ...prefs: string[]) => tastesForSlots(SLOTS, picks, diet(...prefs)).slice(0, 4);
const uses = (picks: TasteId[], ingredient: string) => mains(picks).filter((t) => t.proteinName === ingredient).length;

// Everything on the screen is something the engine can make.
for (const m of MEAL_TASTES) assert.ok(MEAL_TEMPLATES.some((t) => t.id === m.templateId), `${m.id} has a template`);
for (const f of FOOD_TASTES) assert.ok(getIngredientDef(f.ingredient)?.roles.includes("protein"), `${f.id} is a protein`);

// Only foods the diet allows are offered.
for (const id of ["chicken", "salmon", "eggs", "yogurt_bowl", "eggs_on_toast"] as const) {
  assert.ok(offered().includes(id), `${id} offered with no diet`);
  assert.ok(!offered("vegan").includes(id), `${id} not offered to vegans`);
}
assert.ok(!offered("vegetarian").includes("tuna"));
assert.ok(offered("vegetarian").includes("eggs"));
assert.ok(offered("pescatarian").includes("salmon"));
assert.ok(!offered("pescatarian").includes("chicken"));
assert.ok(!offered("gluten_free").includes("peanut_butter_toast"));
assert.ok(!offered("dairy_free").includes("yogurt_bowl"));

// What the browser sends is checked: unknown, repeated and off-diet ids go.
assert.deepEqual(cleanTastes(["chicken", "chicken", "pizza", 7, null], diet()), ["chicken"]);
assert.deepEqual(cleanTastes(["chicken", "tofu"], diet("vegan")), ["tofu"]);
assert.deepEqual(cleanTastes("chicken", diet()), []);
assert.deepEqual(cleanTastes(undefined, diet()), []);

// Nothing picked: a mix, with nothing forced or left out.
for (const t of mains([])) assert.deepEqual(t, {});
// Tofu scramble isn't a default for people who can have eggs, yogurt and bread.
for (const t of breakfasts([])) assert.deepEqual(t.avoidTemplateIds, ["tofu-scramble"]);
for (const t of breakfasts([], "vegan")) assert.equal(t.avoidTemplateIds, undefined);

// Two breakfasts picked: those two, in turn. One: every other, so it isn't daily.
assert.deepEqual(
  breakfasts(["porridge", "eggs_on_toast"]).map((t) => t.templateId),
  ["porridge-bowl", "scrambled-eggs-toast", "porridge-bowl", "scrambled-eggs-toast"],
);
assert.equal(breakfasts(["porridge"]).filter((t) => t.templateId === "porridge-bowl").length, 2);

// Foods are shared evenly, even when a picked dish can't take one (beef curry).
const two: TasteId[] = ["chicken", "beef", "curries", "roasts"];
assert.equal(uses(two, "chicken breast"), 3);
assert.equal(uses(two, "beef mince"), 3);
for (const t of mains(two)) {
  if (t.templateId === "legume-curry") assert.notEqual(t.proteinName, "beef mince");
  // Fish and turkey weren't picked, so they're never used.
  for (const name of ["salmon", "tuna", "cod", "shrimp", "turkey breast"]) assert.ok(t.avoidProteinNames?.includes(name));
}

// One food picked isn't every meal, and salmon stops at two recipes and stays stopped.
assert.equal(uses(["chicken"], "chicken breast"), 4);
assert.equal(uses(["salmon"], "salmon"), 2);
for (const t of mains(["salmon"]).slice(2)) assert.ok(t.avoidProteinNames?.includes("salmon"));
assert.ok(uses(["salmon", "chicken", "tuna", "eggs"], "salmon") <= 2);

// Meat is ruled out for pescatarians with nothing picked too.
for (const t of mains([], "pescatarian")) assert.ok(t.avoidProteinNames?.includes("chicken breast"));

// Salads: every one used to fail the coherence check, so none were ever made.
for (const [name, protein] of [
  ["Chicken Salad", "chicken breast"],
  ["Tuna Salad", "tuna"],
  ["Egg Salad", "egg"],
  ["Tofu Salad", "tofu"],
  ["Chickpeas Salad", "chickpeas"],
] as const) {
  const ingredients = [protein, "tomato", "cucumber", "quinoa", "feta cheese", "avocado", "olive oil"].map((n) => ({
    name: n,
    quantity: 60,
    unit: n === "olive oil" ? "ml" : "g",
  }));
  const steps = buildMethodStepsFromIngredients(ingredients, "lunch", { salad: true });
  assert.deepEqual(validateRecipeCoherence({ name, steps, ingredients }).ok, true, `${name}: ${steps.join(" ")}`);
  assert.ok(!/until tender/.test(steps.join(" ")), "salad vegetables aren't cooked");
  assert.match(steps[steps.length - 1]!, /^Toss everything/);
}

console.log("tastes tests passed");
