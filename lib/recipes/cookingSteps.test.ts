import assert from "node:assert/strict";
import { calculateRecipeNutrition } from "@/lib/nutrition/calculate";
import { buildMethodStepsFromIngredients } from "@/lib/recipes/buildMethodSteps";
import { composeMealFromTemplate } from "@/lib/recipes/composeMealFromTemplate";
import { MEAL_TEMPLATES } from "@/lib/recipes/mealTemplates";
import { orphanIngredients, validateRecipeCoherence } from "@/lib/recipes/recipeCoherence";

/**
 * Cooking steps a person would follow into a mistake, checked on every dish the
 * templates can make rather than a few examples: cucumber cooked "until tender",
 * overnight oats told to simmer or never soaked, and boiled eggs told to fry.
 */

const RAW_COOKED = /(cucumber|lettuce|rocket|radish|watercress)[^.]*(until tender|fry|simmer|roast|boil)/i;

function wrongStep(name: string, steps: string[], ingredients: { name: string; quantity: number; unit: string }[]): string | null {
  const text = steps.join(" ");
  if (steps.some((s) => RAW_COOKED.test(s))) return "a raw vegetable is cooked";
  if (/overnight oats/i.test(name)) {
    if (/simmer|microwave/i.test(text)) return "overnight oats are heated";
    if (!/chill in the fridge/i.test(text)) return "overnight oats are never chilled";
    if (/straight away/i.test(text)) return "overnight oats are served straight away";
  }
  if (/porridge|overnight oats/i.test(name)) {
    const base = ingredients.find((i) => i.name === "oats" || i.name === "buckwheat");
    const milk = ingredients.find((i) => i.name.includes("milk"));
    const first = `Combine ${base?.quantity}g ${base?.name} with ${milk?.quantity}g ${milk?.name} in a bowl or jar.`;
    if (steps[0]!.toLowerCase() !== first.toLowerCase()) return `starts "${steps[0]}"`;
  }
  if (/porridge/i.test(name)) {
    if (/chill|overnight/i.test(text)) return "porridge is chilled";
    if (!/simmer/i.test(text)) return "porridge is never cooked";
  }
  if (/boiled eggs/i.test(name)) {
    if (/fry|beat|scramble/i.test(text)) return "boiled eggs are fried";
    if (!/^boil the eggs/i.test(steps[0]!)) return "boiled eggs are never boiled";
    if (/until tender/i.test(text)) return "the raw vegetables with boiled eggs are cooked";
  }
  const twice = ingredients.find((i) => steps.filter((s) => s.toLowerCase().includes(`${i.quantity}${i.unit} ${i.name}`.toLowerCase())).length > 1);
  if (twice) return `${twice.name} is added twice`;
  const missing = orphanIngredients(steps, ingredients);
  return missing.length ? `${missing.map((i) => i.name).join(", ")} never used` : null;
}

/** Nutrition scales with the amount, so each food is looked up once. */
const per100 = new Map<string, { calories: number; protein_g: number }>();
async function nutrition(ings: { name: string; quantity: number; unit: string }[]) {
  const total = { calories: 0, protein_g: 0 };
  for (const { name, quantity, unit } of ings) {
    const key = `${name}|${unit}`;
    const food = per100.get(key) ?? calculateRecipeNutrition([{ name, quantity: 100, unit }]);
    per100.set(key, food);
    total.calories += (food.calories * quantity) / 100;
    total.protein_g += (food.protein_g * quantity) / 100;
  }
  return total;
}

const DIETS = [
  { vegan: false, vegetarian: false, glutenFree: false },
  { vegan: false, vegetarian: true, glutenFree: false },
  { vegan: true, vegetarian: true, glutenFree: false },
  { vegan: false, vegetarian: false, glutenFree: true },
];

async function main() {
  const faults = new Map<string, string>();
  const seen = new Map<string, number>();
  let dishes = 0;
  let overnightWithPeanutButter = 0;

  for (const template of MEAL_TEMPLATES) {
    for (const mealSlot of template.mealTypes) {
      for (const diet of DIETS) {
        for (const targetCalories of [200, 350, 550, 800]) {
          for (let variantSeed = 0; variantSeed < 36; variantSeed++) {
            const meal = await composeMealFromTemplate(
              { targetCalories, mealSlot, variantSeed, onlyTemplateId: template.id, ...diet },
              nutrition,
            );
            if (!meal) continue;
            dishes++;
            seen.set(meal.templateId, (seen.get(meal.templateId) ?? 0) + 1);
            const steps = buildMethodStepsFromIngredients(meal.ingredients, mealSlot, {
              salad: meal.templateId === "protein-salad",
              dishName: meal.name,
            });
            if (/overnight/i.test(meal.name) && meal.ingredients.some((i) => i.name === "peanut butter")) overnightWithPeanutButter++;
            const wrong = wrongStep(meal.name, steps, meal.ingredients);
            if (wrong) faults.set(`${meal.name} (${mealSlot}): ${wrong}`, steps.join(" | "));
          }
        }
      }
    }
  }

  assert.equal(seen.size, MEAL_TEMPLATES.length, "every template was checked");
  assert.ok(overnightWithPeanutButter > 0, "includes overnight oats with peanut butter");
  assert.deepEqual([...faults].slice(0, 5), [], `${faults.size} kinds of dish have a wrong step`);

  // Written out, as people read them.
  const g = (name: string, quantity: number) => ({ name, quantity, unit: "g" });
  const oats = [g("oats", 50), g("milk", 200), g("apple", 120), g("walnuts", 15)];
  assert.deepEqual(buildMethodStepsFromIngredients(oats, "breakfast", { dishName: "Walnuts Overnight Oats" }), [
    "Combine 50g Oats with 200g Milk in a bowl or jar.",
    "Cover and chill in the fridge for at least 2 hours, or overnight, until thick and creamy.",
    "Scatter over 15g Walnuts.",
    "Top with 120g Apple.",
    "Stir once more and serve cold.",
  ]);
  assert.match(buildMethodStepsFromIngredients(oats, "breakfast", { dishName: "Apple Porridge" })[1]!, /^Simmer gently/);
  assert.deepEqual(
    buildMethodStepsFromIngredients([{ name: "egg", quantity: 2, unit: "each" }, g("cucumber", 90)], "snack", {
      dishName: "Boiled Eggs with Cucumber",
    }),
    [
      "Boil the eggs for 8–10 minutes, cool under cold water, then peel and halve.",
      "Wash the Cucumber and cut into sticks or slices.",
      "Season the eggs lightly and serve everything together.",
    ],
  );
  const bowl = buildMethodStepsFromIngredients([g("cod", 150), g("brown rice", 60), g("cucumber", 90), g("broccoli", 100)], "dinner", {
    dishName: "Cod Brown Rice Bowl",
  });
  assert.ok(bowl.includes("Cook or prepare Broccoli until tender."), "other vegetables are still cooked");
  assert.ok(bowl.includes("Slice 90g Cucumber and add raw, just before serving."));

  // Steps written by AI go through the same check before a recipe is saved.
  const check = (name: string, steps: string[], ingredients: { name: string; quantity: number; unit: string }[]) =>
    validateRecipeCoherence({ name, steps, ingredients }).ok;
  const oatsOnly = [g("oats", 50), g("milk", 200)];
  assert.equal(check("Berry Overnight Oats", ["Simmer the oats and milk until creamy."], oatsOnly), false);
  assert.equal(check("Berry Overnight Oats", ["Mix the oats and milk, then refrigerate overnight."], oatsOnly), true);
  assert.equal(check("Boiled Eggs", ["Beat or fry the eggs."], [{ name: "egg", quantity: 2, unit: "each" }]), false);
  assert.equal(check("Boiled Eggs", ["Hard-boil the eggs."], [{ name: "egg", quantity: 2, unit: "each" }]), true);

  console.log(`cookingSteps.test.ts: ${dishes} dishes from ${seen.size} templates, no wrong steps`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
