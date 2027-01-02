import type { RecipeIngredientInput } from "@/lib/nutrition/calculate";
import type { GoalMealSlot } from "@/lib/ai/goal-matched-recipe";
import { mealLabel } from "@/lib/ai/goal-matched-recipe";
import { orphanIngredients } from "@/lib/recipes/recipeCoherence";
import { cookedWeightFor } from "@/lib/recipes/cookedWeight";

function titleCase(name: string): string {
  return name
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function ingredientNames(ingredients: RecipeIngredientInput[]): string[] {
  return ingredients.map((i) => i.name.toLowerCase());
}

function hasIngredient(ingredients: RecipeIngredientInput[], pattern: RegExp): boolean {
  return ingredientNames(ingredients).some((n) => pattern.test(n));
}

function findIngredient(ingredients: RecipeIngredientInput[], pattern: RegExp): RecipeIngredientInput | undefined {
  return ingredients.find((i) => pattern.test(i.name.toLowerCase()));
}

function formatQty(ing: RecipeIngredientInput): string {
  return ing.unit === "g" || ing.unit === "ml"
    ? `${ing.quantity}${ing.unit}`
    : `${ing.quantity} ${ing.unit}`;
}

/** Bread + toppings — must toast the bread, not a fruit bowl. */
function buildToastSteps(ingredients: RecipeIngredientInput[]): string[] | null {
  const bread = findIngredient(ingredients, /bread|toast|bagel|muffin|crumpet/);
  if (!bread) return null;

  const pb = findIngredient(ingredients, /peanut butter|almond butter|nut butter/);
  const eggs = findIngredient(ingredients, /\begg/);
  const fruit =
    findIngredient(ingredients, /banana/) ??
    ingredients.find((i) => /strawberr|blueberr|raspberr|apple|pear|grape/i.test(i.name));

  const steps: string[] = [
    `Toast the ${titleCase(bread.name)} (${formatQty(bread)}) until golden and crisp.`,
  ];

  if (eggs) {
    steps.push(`Scramble or fry the ${titleCase(eggs.name)} in a non-stick pan until set.`);
  }
  if (pb) {
    steps.push(`Spread ${formatQty(pb)} ${titleCase(pb.name)} evenly over the toast.`);
  }
  if (fruit) {
    steps.push(`Top with sliced ${titleCase(fruit.name)} and serve immediately.`);
  } else if (eggs) {
    steps.push(`Pile the eggs on the toast, season lightly, and serve.`);
  } else {
    steps.push(`Serve the toast straight away while warm.`);
  }

  return steps.length >= 2 ? steps : null;
}

const LIQUID_PATTERN = /\b(milk|water|stock|broth|juice|cream)\b/;
const FRUIT_PATTERN = /\b(banana|strawberr|blueberr|raspberr|blackberr|apple|pear|orange|grape|mango|peach|plum|kiwi|pineapple|melon|berries)\b/;
const VEG_PATTERN =
  /\b(broccoli|spinach|kale|pepper|carrot|tomato|onion|lettuce|cucumber|beans|peas|mushroom|courgette|cabbage|leek|asparagus|aubergine|squash|sweetcorn|corn)\b/;
/** Never cooked, except cucumber in a cucumber stir-fry. Cucumber was told to "cook until tender". */
const RAW_VEG_PATTERN = /\b(cucumber|lettuce|rocket|radish|watercress|salad lea(?:f|ve))\b/;
const TOPPING_PATTERN = /\b(almond|walnut|cashew|pecan|seed|chia|granola|nut|avocado)\b/;
const FAT_PATTERN = /\b(oil|butter(?! bean))\b/;
const CHEESE_PATTERN = /\b(cheese|feta|parmesan|cheddar|mozzarella|halloumi)\b/;
const HERB_SPICE_PATTERN =
  /\b(salt|pepper corns?|paprika|cumin|turmeric|cinnamon|oregano|thyme|rosemary|basil|coriander|parsley|chilli|chili|spice|seasoning|herbs?)\b/;

/**
 * Phrase an ingredient the way it is actually used, rather than "Prepare X and add
 * to the dish before serving" for everything. That generic line produced
 * instructions like seasoning almond milk and cooking it "until safe to eat".
 */
/** Fold plurals so "mushrooms" matches a "mushroom" pattern. */
function singular(word: string): string {
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith("oes") && word.length > 4) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss") && word.length > 3) return word.slice(0, -1);
  return word;
}

function describeAddStep(ing: RecipeIngredientInput): string {
  const name = ing.name
    .toLowerCase()
    .split(/\s+/)
    .map(singular)
    .join(" ");
  const label = titleCase(ing.name);
  const qty = formatQty(ing);

  if (/\bavocado\b/.test(name)) return `Slice ${qty} ${label} and lay on top.`;
  if (HERB_SPICE_PATTERN.test(name)) return `Season with ${qty} ${label}.`;
  if (FAT_PATTERN.test(name)) return `Drizzle over ${qty} ${label}.`;
  if (LIQUID_PATTERN.test(name)) return `Pour in ${qty} ${label} and stir through.`;
  if (CHEESE_PATTERN.test(name)) return `Crumble over ${qty} ${label}.`;
  if (TOPPING_PATTERN.test(name)) return `Scatter over ${qty} ${label}.`;
  if (FRUIT_PATTERN.test(name)) return `Top with ${qty} ${label}.`;
  if (RAW_VEG_PATTERN.test(name)) return `Slice ${qty} ${label} and add raw, just before serving.`;
  if (VEG_PATTERN.test(name)) return `Add ${qty} ${label} and cook until tender.`;
  return `Add ${qty} ${label} to the dish.`;
}

function appendStepsForOrphanIngredients(
  steps: string[],
  ingredients: RecipeIngredientInput[],
): string[] {
  const orphans = orphanIngredients(steps, ingredients);
  if (!orphans.length) return steps;

  const out = [...steps];
  const insertAt = Math.max(out.length - 1, 0);
  for (const ing of orphans) {
    out.splice(insertAt, 0, describeAddStep(ing));
  }
  return out;
}

const COOKING_STEP = /\b(cook|fry|brown|warm through)\b/i;

/**
 * In a dish named as a cucumber stir-fry the cucumber is cooked, but only just:
 * it goes in after everything else has cooked. null for any other dish, where
 * it's added raw.
 */
function buildCucumberStirFrySteps(
  steps: string[],
  ingredients: RecipeIngredientInput[],
  dishName: string,
): string[] | null {
  if (!/\bcucumber\b/i.test(dishName) || !/\bstir[- ]?fr(?:y|ies|ied)\b/i.test(dishName)) return null;
  const cucumber = findIngredient(ingredients, /\bcucumber\b/);
  if (!cucumber) return null;
  const out = appendStepsForOrphanIngredients(steps, ingredients.filter((i) => i !== cucumber));
  const lastCooked = out.reduce((last, step, i) => (COOKING_STEP.test(step) ? i : last), -1);
  out.splice(
    lastCooked + 1,
    0,
    `Add ${formatQty(cucumber)} ${titleCase(cucumber.name)} to the pan for the last 1–2 minutes, until warmed through but still crisp.`,
  );
  return out;
}

/** Oats / yoghurt / nut-butter bowls — no frying eggs or chicken. */
function buildNoCookBowlSteps(
  ingredients: RecipeIngredientInput[],
  mealSlot: GoalMealSlot,
  overnight: boolean,
): string[] | null {
  // Not oat milk: a buckwheat porridge was told to combine the oat milk with itself.
  const oats = findIngredient(ingredients, /\boats?\b(?! milk)|\bbuckwheat\b/);
  const pb = findIngredient(ingredients, /peanut butter/);
  const banana = findIngredient(ingredients, /banana/);
  const yoghurt = findIngredient(ingredients, /yoghurt|yogurt|skyr/);
  const cottage = findIngredient(ingredients, /cottage cheese/);
  const chia = findIngredient(ingredients, /chia/);

  const milk = findIngredient(ingredients, /\bmilk\b/);
  const isBowl =
    (oats || yoghurt || cottage) &&
    // Oats + a milk is porridge / overnight oats — the most common breakfast the
    // generator makes. Without this it fell through to the generic builder and
    // told users to season the almond milk and cook it "until safe to eat".
    (pb || yoghurt || cottage || chia || (oats && milk)) &&
    !hasIngredient(ingredients, /\begg|chicken|salmon|tuna|beef|turkey|shrimp\b/);

  // With oats it's a bowl of oats. Peanut Butter Overnight Oats came through here
  // and was told to put peanut butter on a banana, and never to soak the oats.
  const isFruitNutSnack =
    pb &&
    !oats &&
    (banana || ingredients.some((i) => /strawberr|blueberr|raspberr|apple|pear|grape/i.test(i.name))) &&
    !hasIngredient(ingredients, /\begg|chicken|salmon|tuna|beef|turkey|shrimp\b/) &&
    !hasIngredient(ingredients, /bread|toast|bagel|muffin|crumpet/);

  if (isFruitNutSnack) {
    const fruit = banana ?? ingredients.find((i) => /strawberr|blueberr|raspberr|apple|pear|grape/i.test(i.name));
    const steps: string[] = [];
    if (fruit) {
      steps.push(`Slice the ${titleCase(fruit.name)} and arrange on a plate or in a bowl.`);
    }
    steps.push(`Spread or drizzle ${formatQty(pb!)} ${titleCase(pb!.name)} over the fruit and serve.`);
    return steps.length >= 2 ? steps : null;
  }

  if (!isBowl) return null;

  const steps: string[] = [];

  if (oats && milk) {
    steps.push(
      `Combine ${formatQty(oats)} ${titleCase(oats.name)} with ${formatQty(milk)} ${titleCase(milk.name)} in a bowl or jar.`,
    );
    steps.push(
      // The dish decides, not the meal: overnight oats at breakfast were told to simmer.
      overnight || mealSlot !== "breakfast"
        ? `Cover and chill in the fridge for at least 2 hours, or overnight, until thick and creamy.`
        : /buckwheat/i.test(oats.name)
          ? `Simmer gently for 10–15 minutes until soft and creamy, stirring often and adding a splash of water if it dries out.`
          : `Simmer gently for 4–5 minutes until creamy, stirring often (or microwave 90 seconds).`,
    );
  } else if (oats) {
    steps.push(
      `Stir ${formatQty(oats)} ${titleCase(oats.name)} with a splash of water or milk until creamy (microwave 90 seconds or soak 5 minutes).`,
    );
  }

  if (pb && banana) {
    steps.push(`Slice the ${titleCase(banana.name)} and stir ${formatQty(pb)} ${titleCase(pb.name)} through the oats.`);
  } else if (pb) {
    steps.push(`Stir ${formatQty(pb)} ${titleCase(pb.name)} through until evenly mixed.`);
  } else if (banana && yoghurt) {
    steps.push(`Slice the ${titleCase(banana.name)} and fold through ${formatQty(yoghurt!)} ${titleCase(yoghurt!.name)}.`);
  } else if (yoghurt || cottage) {
    const dairy = yoghurt ?? cottage!;
    steps.push(`Spoon ${formatQty(dairy)} ${titleCase(dairy.name)} into a bowl.`);
  }

  if (chia) {
    steps.push(`Sprinkle over ${formatQty(chia)} ${titleCase(chia.name)} and stir once more.`);
  }

  const berries = ingredients.filter((i) => /strawberr|blueberr|raspberr/i.test(i.name));
  if (berries.length) {
    steps.push(`Top with ${berries.map((b) => titleCase(b.name)).join(" and ")} and serve.`);
  } else if (overnight) {
    steps.push(`Stir once more and serve cold.`);
  } else {
    steps.push(`Serve straight away as a ${mealLabel(mealSlot).toLowerCase()}.`);
  }

  return steps.length >= 2 ? steps : null;
}

const BOIL_EGGS_STEP = `Boil the eggs for 8–10 minutes, cool under cold water, then peel and halve.`;

/** "Tomato", "Tomato and Cucumber", "Tomato, Cucumber and Carrot". */
function listNames(items: RecipeIngredientInput[]): string {
  const names = items.map((i) => titleCase(i.name));
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0]!;
}

function vegetablesIn(ingredients: RecipeIngredientInput[]): RecipeIngredientInput[] {
  return ingredients.filter((i) => {
    const name = i.name.toLowerCase().split(/\s+/).map(singular).join(" ");
    return VEG_PATTERN.test(name) || RAW_VEG_PATTERN.test(name);
  });
}

/**
 * Boiled eggs with raw vegetables to dip or slice. The general steps said to
 * beat or fry the eggs and cook the carrot sticks until tender.
 */
function buildBoiledEggSteps(ingredients: RecipeIngredientInput[]): string[] | null {
  if (!hasIngredient(ingredients, /\beggs?\b/)) return null;
  const steps = [BOIL_EGGS_STEP];
  const raw = vegetablesIn(ingredients);
  if (raw.length) steps.push(`Wash the ${listNames(raw)} and cut into sticks or slices.`);
  steps.push(`Season the eggs lightly and serve everything together.`);
  return steps;
}

function mainProtein(ingredients: RecipeIngredientInput[]): string | null {
  const proteins = [
    "chicken breast",
    "chicken",
    "salmon",
    "tuna",
    "turkey",
    "beef mince",
    "beef",
    "shrimp",
    "prawn",
    // White fish and other meats were missing entirely, so a cod dinner got no
    // cooking step and the fish was appended as a generic "add to the dish".
    "cod",
    "haddock",
    "mackerel",
    "sea bass",
    "trout",
    "tilapia",
    "pork",
    "lamb",
    "duck",
    "tofu",
    "lentils",
    "chickpeas",
    "egg",
    "eggs",
    "greek yogurt",
    "cottage cheese",
    "peanut butter",
  ];
  const names = ingredientNames(ingredients);
  for (const p of proteins) {
    if (names.some((n) => n.includes(p))) return titleCase(p);
  }
  // No fallback to "whatever weighs most". It picked almond milk as the protein
  // of an overnight-oats snack and told the user to season it and cook it through.
  return null;
}

/** How to cook the main protein, or null when there is nothing to cook. */
function cookProteinStep(protein: string): string | null {
  if (/peanut butter/i.test(protein)) return null;
  if (/egg/i.test(protein)) return `Beat or fry the eggs until cooked to your liking.`;
  if (/yoghurt|yogurt|cottage/i.test(protein)) return `Spoon the ${protein} into a bowl — no cooking needed.`;
  if (/cod|haddock|salmon|mackerel|sea bass|trout|tilapia|tuna/i.test(protein)) {
    return `Season the ${protein} and pan-fry or bake for 10–12 minutes, until it flakes easily.`;
  }
  if (/mince/i.test(protein)) return `Brown the ${protein} in a hot pan, breaking it up, until cooked through.`;
  if (/tofu/i.test(protein)) return `Press and cube the ${protein}, then fry until golden on all sides.`;
  if (/lentils|chickpeas/i.test(protein)) return `Rinse the ${protein} and warm through.`;
  if (/shrimp|prawn/i.test(protein)) return `Fry the ${protein} for 2–3 minutes a side, until pink and opaque.`;
  // "until safe to eat" reads like a warning label, not a recipe.
  return `Season the ${protein} and cook through, turning once, until done.`;
}

/**
 * A salad's vegetables stay raw. The general steps cooked them "until tender"
 * and never said to toss or dress anything, so the coherence check threw out
 * every salad the templates made.
 */
function buildSaladSteps(ingredients: RecipeIngredientInput[]): string[] {
  const steps: string[] = [];
  const grain = findIngredient(ingredients, /quinoa|rice|pasta|couscous|bulgur/);
  if (grain) {
    const cooked = grain.unit === "g" ? cookedWeightFor(grain.name, grain.quantity) : null;
    steps.push(
      `Cook ${formatQty(grain)} ${titleCase(grain.name)} according to pack instructions${
        cooked != null ? ` (about ${cooked}g once cooked)` : ""
      }, then leave to cool.`,
    );
  }

  const protein = mainProtein(ingredients);
  if (protein && /egg/i.test(protein)) {
    steps.push(BOIL_EGGS_STEP);
  } else if (protein && /lentils|chickpeas/i.test(protein)) {
    steps.push(`Rinse and drain the ${protein}.`);
  } else {
    const step = protein ? cookProteinStep(protein) : null;
    if (step) steps.push(step);
  }

  const raw = vegetablesIn(ingredients);
  if (raw.length) steps.push(`Wash the ${listNames(raw)}, and chop or slice into bite-sized pieces.`);

  const oil = findIngredient(ingredients, /\boil\b/);
  steps.push(
    oil
      ? `Toss everything in a large bowl with ${formatQty(oil)} ${titleCase(oil.name)}, season, and serve.`
      : `Toss everything together in a large bowl, season, and serve.`,
  );
  return appendStepsForOrphanIngredients(steps, ingredients);
}

/** Deterministic method steps from drafted ingredients (DB path — no LLM required). */
export function buildMethodStepsFromIngredients(
  ingredients: RecipeIngredientInput[],
  mealSlot: GoalMealSlot,
  /** dishName: what the recipe is called. The same foods make porridge or overnight oats. */
  options: { salad?: boolean; dishName?: string } = {},
): string[] {
  if (options.salad) return buildSaladSteps(ingredients);
  const dishName = options.dishName ?? "";

  const boiledEggSteps = /\bboiled eggs?\b/i.test(dishName) ? buildBoiledEggSteps(ingredients) : null;
  if (boiledEggSteps) return appendStepsForOrphanIngredients(boiledEggSteps, ingredients);

  const toastSteps = buildToastSteps(ingredients);
  if (toastSteps) {
    return appendStepsForOrphanIngredients(toastSteps, ingredients);
  }

  const bowlSteps = buildNoCookBowlSteps(ingredients, mealSlot, /\bovernight\b/i.test(dishName));
  if (bowlSteps) {
    return appendStepsForOrphanIngredients(bowlSteps, ingredients);
  }

  const protein = mainProtein(ingredients);
  // Cucumber and salad leaves are left out: they're added at the end.
  const veg = ingredients
    .filter((i) => /broccoli|spinach|pepper|carrot|tomato|onion|beans|peas/i.test(i.name))
    .map((i) => titleCase(i.name));

  // No "gather and weigh ingredients" opener — it is filler, not a cooking step.
  const steps: string[] = [];

  const proteinStep = protein ? cookProteinStep(protein) : null;
  if (proteinStep) steps.push(proteinStep);

  if (veg.length) {
    steps.push(`Cook or prepare ${veg.slice(0, 2).join(" and ")} until tender.`);
  }

  const carbs = ingredients.find((i) =>
    /rice|oats|pasta|quinoa|potato|sweet potato|bread|tortilla/i.test(i.name),
  );
  if (carbs) {
    // Grain quantities are dry, as bought; say what that becomes on the plate.
    const cooked = carbs.unit === "g" ? cookedWeightFor(carbs.name, carbs.quantity) : null;
    steps.push(
      cooked != null
        ? `Cook ${formatQty(carbs)} ${titleCase(carbs.name)} according to pack instructions (about ${cooked}g once cooked).`
        : `Cook ${titleCase(carbs.name)} (${formatQty(carbs)}) according to pack instructions or until done.`,
    );
  }

  if (hasIngredient(ingredients, /peanut butter/) && !steps.some((s) => /peanut butter/i.test(s))) {
    const pb = findIngredient(ingredients, /peanut butter/)!;
    steps.push(`Stir ${formatQty(pb)} ${titleCase(pb.name)} through before serving.`);
  }

  steps.push("Combine everything on a plate or bowl, adjust seasoning, and serve.");
  return buildCucumberStirFrySteps(steps, ingredients, dishName) ?? appendStepsForOrphanIngredients(steps, ingredients);
}

export function formatDescriptionWithMethod(intro: string, steps: string[]): string {
  const body = intro.trim();
  const method = steps.map((s, i) => `${i + 1}. ${s}`).join("\n");
  return body ? `${body}\n\nMethod\n${method}` : `Method\n${method}`;
}
