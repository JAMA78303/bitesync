import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { formatAmount, formatQty, ingredientLine, pageDescription, RECIPES, relatedRecipes } from "./index";

const article = (slug: string) => readFileSync(join(__dirname, "../blog", `${slug}.mdx`), "utf8");

assert.equal(new Set(RECIPES.map((r) => r.slug)).size, RECIPES.length, "slugs are unique");

for (const r of RECIPES) {
  // Each page must say what its article says: same figures, same amounts.
  const section = article(r.article).split(`### ${r.articleName}\n`)[1]?.split(/\n###? /)[0];
  assert.ok(section, `${r.slug}: "${r.articleName}" is in ${r.article}`);
  const m = section.match(/\*([\d,]+) kcal · (\d+) g protein · (\d+) g fibre\*/);
  assert.deepEqual(
    [r.nutrition.kcal, r.nutrition.protein, r.nutrition.fibre],
    [m![1], m![2], m![3]].map((x) => Number(x.replace(",", ""))),
    `${r.slug}: nutrition matches the article`,
  );
  const lines = [...section.matchAll(/^- (.*)$/gm)].map((x) => x[1].replace("slices wholemeal", "slices of wholemeal").replace("slice wholemeal", "slice of wholemeal").replace("tin tuna", "tin of tuna"));
  assert.deepEqual(r.ingredients.map(ingredientLine), lines, `${r.slug}: ingredients match the article`);

  // Calories agree with the macros. CoFID leaves fibre out of its energy
  // figures (food labels count it at 2 kcal/g), so it isn't added here.
  const n = r.nutrition;
  const fromMacros = n.protein * 4 + n.carbs * 3.75 + n.fat * 9;
  assert.ok(Math.abs(fromMacros - n.kcal) / n.kcal < 0.06, `${r.slug}: ${n.kcal} kcal vs ${Math.round(fromMacros)} from macros`);
  assert.ok(n.protein >= 30, `${r.slug}: high protein means 30 g or more`);

  if (r.vegan) assert.ok(r.vegetarian, `${r.slug}: vegan is vegetarian`);
  const names = r.ingredients.map((i) => i.name).join(" ");
  if (r.vegetarian) assert.doesNotMatch(names, /chicken|beef|turkey|salmon|cod|tuna|prawn|pork|parmesan/i, r.slug);
  if (r.vegan) assert.doesNotMatch(names, /egg|milk|yogurt|quark|cheese|feta|paneer|honey|cheddar/i, r.slug);

  const contains = r.contains.join(" ");
  for (const [food, allergen] of [
    [/milk|yogurt|quark|cheese|feta|cheddar|parmesan|pesto/i, /milk/],
    [/\beggs?\b/i, /egg/],
    [/bread|pitta|oats|spaghetti|noodles|soy sauce/i, /gluten/],
    [/soy sauce|soya beans|tofu|tempeh/i, /soya/],
    [/salmon|cod|tuna/i, /fish/],
    [/prawn/i, /crustaceans/],
    [/almond|pesto/i, /nuts/],
    [/hummus/i, /sesame/],
  ] as const) {
    if (food.test(names)) assert.match(contains, allergen, `${r.slug}: lists ${allergen}`);
  }

  assert.ok(r.steps.length >= 2 && r.steps.every((s) => s.endsWith(".")), `${r.slug}: steps`);
  assert.ok(pageDescription(r).length <= 160, `${r.slug}: description is ${pageDescription(r).length} characters`);
  const related = relatedRecipes(r);
  assert.equal(new Set(related).size, 3);
  assert.ok(!related.includes(r));
}

const linked = new Set(RECIPES.flatMap((r) => relatedRecipes(r).map((x) => x.slug)));
for (const r of RECIPES) assert.ok(linked.has(r.slug), `${r.slug} is linked from no other recipe`);

assert.equal(formatQty(0.5), "½");
assert.equal(formatQty(1.5), "1½");
assert.equal(formatQty(1200), "1,200");
assert.equal(formatAmount({ qty: 150, unit: "g", name: "x" }, 4), "600\u00a0g");
assert.equal(formatAmount({ qty: 3, unit: "tsp", name: "x" }, 4), "4\u00a0tbsp");
assert.equal(formatAmount({ qty: 3, unit: "tsp", name: "x" }, 1), "3\u00a0tsp");
assert.equal(formatAmount({ qty: 2, unit: "tsp", name: "x" }, 4), "8\u00a0tsp");

console.log("recipe pages tests passed");
