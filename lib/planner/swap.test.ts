import {
  dishSimilarity,
  dishWords,
  pickSwapRecipe,
  rankSwapCandidates,
  swapTargets,
  type SwapCandidate,
  type SwapContext,
} from "@/lib/planner/swap";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

const r = (
  id: string,
  name: string,
  calories: number | null,
  protein: number | null,
  ingredientNames: string[],
  dietWarningCount = 0,
): SwapCandidate => ({ id, name, calories, protein, ingredientNames, dietWarningCount });

const pool: SwapCandidate[] = [
  r("curry", "Chicken Curry With Rice", 620, 45, ["chicken breast", "rice", "curry paste"]),
  r("chilli", "Beef Chilli With Rice", 640, 42, ["beef mince", "rice", "kidney beans"]),
  r("pasta", "Tomato Pasta", 610, 14, ["pasta", "tomato", "garlic"]),
  r("salmon", "Salmon With New Potatoes", 900, 48, ["salmon", "new potatoes", "green beans"]),
  r("tofu", "Tofu Stir Fry", 600, 38, ["tofu", "noodles", "pak choi"]),
  r("oats", "Banana Overnight Oats", 420, 18, ["oats", "banana", "milk"]),
  r("porridge", "Berry Porridge", 380, 15, ["oats", "blueberries", "milk"]),
  r("eggs", "Scrambled Eggs On Toast", 450, 26, ["eggs", "bread", "butter"]),
  r("yog", "Greek Yoghurt And Berries", 180, 17, ["greek yoghurt", "raspberries"]),
  r("apple-pb", "Apple With Peanut Butter", 210, 6, ["apple", "peanut butter"]),
  r("nocal", "Mystery Stew", null, null, ["beef", "carrot"]),
];

const base = (over: Partial<SwapContext>): SwapContext => ({
  mealType: "dinner",
  currentRecipeId: "curry",
  currentCalories: 620,
  currentProtein: 45,
  dayOtherCalories: 1380,
  dayOtherProtein: 105,
  dayRecipeIds: ["curry"],
  weekUseCount: new Map(),
  dailyCalorieTarget: 2000,
  dailyProteinTarget: 150,
  ...over,
});

// Never offers the meal being swapped out.
{
  const ranked = rankSwapCandidates(pool, base({}));
  assert(!ranked.some((c) => c.id === "curry"), "current recipe is never offered");
}

// A dinner swap keeps to dinner-type meals: no porridge or overnight oats.
{
  const ranked = rankSwapCandidates(pool, base({}));
  assert(ranked.length > 0, "dinner has candidates");
  assert(!ranked.some((c) => c.id === "oats" || c.id === "porridge"), "no breakfast dishes at dinner");
}

// Close on calories and protein wins: tomato pasta (similar kcal, 14 g protein)
// and salmon (900 kcal) lose to the chilli and the tofu.
{
  const ranked = rankSwapCandidates(pool, base({})).map((c) => c.id);
  assert(["chilli", "tofu"].includes(ranked[0]!), `expected chilli or tofu first, got ${ranked[0]}`);
  assert(ranked.indexOf("pasta") > 1 && ranked.indexOf("salmon") > 1, `pasta and salmon rank lower: ${ranked.join(",")}`);
}

// Swap means something different: a near-copy of the meal loses to a
// different dish with the same macros.
{
  const lib = [
    r("toast-spinach", "Scrambled Eggs & Spinach On Toast", 534, 33, ["eggs", "bread", "spinach"]),
    r("toast-mushroom", "Scrambled Eggs & Mushroom On Toast", 530, 32, ["eggs", "bread", "mushrooms"]),
    r("tofu-scramble", "Tofu Scramble With Mushroom", 520, 30, ["tofu", "mushrooms", "spinach"]),
  ];
  const pick = pickSwapRecipe(
    lib,
    base({ mealType: "breakfast", currentRecipeId: "toast-spinach", currentCalories: 534, currentProtein: 33, dayRecipeIds: [] }),
  );
  assert(pick?.id === "tofu-scramble", `expected a different dish, got ${pick?.id}`);
}

// Dish words and likeness.
{
  const eggs = dishWords("Boiled Eggs With Cucumber");
  assert([...eggs].join(",") === "boiled,egg,cucumber", `dish words: ${[...eggs].join(",")}`);
  assert(dishWords("Roasted Potatoes").has("potato"), "potatoes → potato");
  const cups = dishWords("Egg & Cucumber Snack Cups");
  assert(Math.abs(dishSimilarity(eggs, cups) - 2 / 3) < 1e-9, "egg snacks two-thirds alike");
  assert(dishSimilarity(dishWords("Chicken Curry With Rice"), dishWords("Tofu Stir Fry")) === 0, "different dishes 0");
}

// A recipe with no calories isn't picked while others are available.
{
  const ranked = rankSwapCandidates(pool, base({}));
  assert(!ranked.some((c) => c.id === "nocal"), "no-calorie recipe left out");
}

// Diet: a vegetarian user gets the tofu, not the chilli, when the chilli isn't marked vegetarian.
{
  const vegPool = pool.map((c) =>
    ["curry", "chilli", "salmon", "nocal"].includes(c.id) ? { ...c, dietWarningCount: 1 } : c,
  );
  const pick = pickSwapRecipe(vegPool, base({}));
  assert(pick?.id === "tofu", `expected tofu for a vegetarian, got ${pick?.id}`);
}

// Pressing Swap again moves on: recipes already shown are passed over.
{
  const pick = pickSwapRecipe(pool, base({ skipRecipeIds: ["chilli"] }));
  assert(pick != null && pick.id !== "chilli", "second swap offers something new");
}

// ...and comes back round when everything has been seen, rather than giving up.
{
  const all = pool.map((c) => c.id);
  const pick = pickSwapRecipe(pool, base({ skipRecipeIds: all }));
  assert(pick != null && pick.id !== "curry", "exhausted skip list wraps round");
}

// Variety: a recipe already used three times this week loses to an equally good one.
{
  const twins = [
    r("a", "Chicken Curry With Rice", 620, 45, ["chicken breast", "rice"]),
    r("b", "Chicken Tikka With Rice", 620, 45, ["chicken breast", "rice"]),
    r("c", "Chicken Korma With Rice", 620, 45, ["chicken breast", "rice"]),
  ];
  const pick = pickSwapRecipe(twins, base({ currentRecipeId: "a", weekUseCount: new Map([["b", 3]]) }));
  assert(pick?.id === "c", `expected the less-used twin, got ${pick?.id}`);
}

// Breakfast swaps stay breakfast.
{
  const pick = pickSwapRecipe(
    pool,
    base({ mealType: "breakfast", currentRecipeId: "oats", currentCalories: 420, currentProtein: 18, dayRecipeIds: ["oats"] }),
  );
  assert(pick != null && ["porridge", "eggs", "yog"].includes(pick.id), `breakfast pick was ${pick?.id}`);
}

// Snack swaps stay snack-sized.
{
  const pick = pickSwapRecipe(
    pool,
    base({ mealType: "snack", currentRecipeId: "yog", currentCalories: 180, currentProtein: 17, dayRecipeIds: ["yog"] }),
  );
  assert(pick?.id === "apple-pb", `snack pick was ${pick?.id}`);
}

// Nothing fits: null, not a dinner in the snack slot.
{
  const dinnersOnly = pool.filter((c) => ["curry", "chilli", "salmon"].includes(c.id));
  const pick = pickSwapRecipe(dinnersOnly, base({ mealType: "snack", currentRecipeId: "x", currentCalories: 200 }));
  assert(pick === null, "no snack in a dinner-only library");
}

// Yesterday's dinner isn't served again when something nearly as good fits
// (7 Dec 2026: four swaps on one week gave the same stir-fry on Tue and Wed).
{
  const withoutNearby = pickSwapRecipe(pool, base({}));
  assert(withoutNearby?.id === "tofu", `setup: tofu is the best fit, got ${withoutNearby?.id}`);
  const pick = pickSwapRecipe(pool, base({ nearbyDayRecipeIds: ["tofu"] }));
  assert(pick?.id === "chilli", `tofu is on the day before, so expected the chilli, got ${pick?.id}`);
}

// A recipe the week already has twice loses to a fresh one with a similar fit.
{
  const pick = pickSwapRecipe(pool, base({ weekUseCount: new Map([["tofu", 2]]) }));
  assert(pick?.id === "chilli", `expected the chilli over a tofu dish the week has twice, got ${pick?.id}`);
}

// But a neighbouring day's dish still wins when it's the only one that fits.
{
  const lone = pool.filter((c) => ["curry", "tofu", "oats"].includes(c.id));
  const pick = pickSwapRecipe(lone, base({ nearbyDayRecipeIds: ["tofu"] }));
  assert(pick?.id === "tofu", `the only dinner left should still be offered, got ${pick?.id}`);
}

// Targets: the day is 300 kcal over, so the replacement aims lower, but by no more than 20%.
{
  const t = swapTargets(base({ dayOtherCalories: 1680 }));
  assert(t.kcal === 496, `expected 620 - 20% = 496, got ${t.kcal}`);
}

// Targets: a day right on target keeps the meal's own calories.
{
  const t = swapTargets(base({}));
  assert(t.kcal === 620, `expected 620, got ${t.kcal}`);
}

// Targets: a day short on protein asks more of the replacement.
{
  const t = swapTargets(base({ dayOtherProtein: 80 }));
  assert(t.protein > 45, `expected protein above 45, got ${t.protein}`);
}

// Targets: no calories on the meal being replaced falls back to the slot's share of the day.
{
  const t = swapTargets(base({ currentCalories: null }));
  assert(t.kcal === 700, `expected 35% of 2000 = 700, got ${t.kcal}`);
}

console.log("swap.test.ts: all assertions passed");
