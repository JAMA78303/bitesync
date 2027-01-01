import {
  dishSimilarity,
  dishWords,
  pickSwapRecipe,
  rankSwapCandidates,
  swapKeepsDay,
  swapPickFits,
  swapProteinFloor,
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

// Keeping the day on target comes before variety: a dish the week has three
// times beats fresh ones that take the day out of its calories (1 Jan 2027).
{
  const lib = [
    r("curry", "Chicken Curry With Rice", 620, 45, ["chicken breast", "rice"]),
    r("fits", "Turkey Noodles", 640, 44, ["turkey", "noodles"]),
    r("big", "Lamb Pilaf", 800, 50, ["lamb", "rice"]),
    r("small", "Prawn Salad", 440, 45, ["prawns", "lettuce"]),
  ];
  const ctx = base({ weekUseCount: new Map([["fits", 3]]), nearbyDayRecipeIds: ["fits"] });
  assert(pickSwapRecipe(lib, ctx)?.id === "fits", "the recipe that keeps the day on target comes first");
}

// The calorie range is the planner's own: 2,000 kcal gives 1,860 to 2,140.
{
  const ctx = base({});
  assert(swapKeepsDay({ calories: 760, protein: 45 }, ctx), "2,140 is in range");
  assert(!swapKeepsDay({ calories: 761, protein: 45 }, ctx), "2,141 is over");
  assert(swapKeepsDay({ calories: 480, protein: 45 }, ctx), "1,860 is in range");
  assert(!swapKeepsDay({ calories: 479, protein: 45 }, ctx), "1,859 is under");
  assert(!swapKeepsDay({ calories: null, protein: 45 }, ctx), "unknown calories never fit");
}

// Protein: a day that reaches it must still reach 95% of it.
{
  const ctx = base({});
  assert(Math.abs(swapProteinFloor(ctx) - 37.5) < 1e-9, `142.5 - 105 = 37.5, got ${swapProteinFloor(ctx)}`);
  assert(!swapKeepsDay({ calories: 620, protein: 37 }, ctx), "too little protein doesn't fit");
  // A day already short asks for about what the old meal had.
  assert(Math.abs(swapProteinFloor(base({ dayOtherProtein: 60 })) - 40.5) < 1e-9, "45 g less 10%");
  assert(swapProteinFloor(base({ dailyProteinTarget: null })) === 0, "no target, no floor");
}

// A half-planned day can't be in range, so the meal stays close to the old one.
{
  const ctx = base({ dayOtherCalories: 0, dayOtherProtein: 0 });
  assert(!swapKeepsDay({ calories: 1400, protein: 90 }, ctx), "one dinner doesn't swell to fill an empty day");
  assert(swapKeepsDay({ calories: 720, protein: 45 }, ctx), "a similar dinner fits");
}

// Carbs: of two that fit, the one that keeps the day inside its carbs wins.
{
  const lib = [
    { ...r("rice", "Turkey Rice Bowl", 620, 45, ["turkey", "rice"]), carbs: 110 },
    { ...r("lean", "Cod And Greens", 600, 45, ["cod", "greens"]), carbs: 45 },
  ];
  const ctx = base({ dayOtherCarbs: 170, dailyCarbTarget: 219 });
  assert(pickSwapRecipe(lib, ctx)?.id === "lean", "over on carbs loses");
}

// When to make a recipe instead: nothing fits, a repeat on the day, or the same dish again.
{
  const good = r("g", "Cod And Greens", 620, 45, ["cod"]);
  assert(swapPickFits(good, base({}), ["Chicken Curry With Rice"]), "a good different dish is used");
  assert(!swapPickFits(null, base({})), "nothing to pick");
  assert(!swapPickFits({ ...good, calories: 900 }, base({})), "out of range");
  assert(!swapPickFits(good, base({ dayRecipeIds: ["g"] })), "already on this day");
  assert(!swapPickFits({ ...good, name: "Chicken Curry With Noodles" }, base({}), ["Chicken Curry With Rice"]), "near-copy");
}

console.log("swap.test.ts: all assertions passed");
