import type { GoalMealSlot, ProteinAxis } from "@/lib/ai/goal-matched-recipe";
import type { BulkFillSlotPlan, HardDietConstraints } from "@/lib/recipes/bulkFillLibrary";
import { INGREDIENT_CATALOG, dietAllows } from "@/lib/recipes/ingredientRoles";
import { templatesFor, type MealTemplate } from "@/lib/recipes/mealTemplates";

/**
 * "What do you like eating?", the one question between someone's targets and
 * their first planned week.
 *
 * Of the seven people who signed up between 14 and 23 December 2026, six
 * finished the targets step. Four of them left within ten seconds of the next
 * screen, which asked them nothing: it listed starter recipes and a Continue
 * button, with a third screen and a Generate button after that. So the two
 * became this one, and what's tapped here decides which starter recipes are made.
 */

export type MealTasteId =
  | "porridge"
  | "overnight_oats"
  | "yogurt_bowl"
  | "eggs_on_toast"
  | "tofu_scramble"
  | "peanut_butter_toast"
  | "bowls"
  | "stir_fries"
  | "roasts"
  | "salads"
  | "curries";

export type FoodTasteId =
  | "chicken"
  | "turkey"
  | "beef"
  | "salmon"
  | "tuna"
  | "white_fish"
  | "prawns"
  | "eggs"
  | "tofu"
  | "lentils"
  | "chickpeas";

export type TasteId = MealTasteId | FoodTasteId;

type MealTaste = { id: MealTasteId; label: string; group: "breakfast" | "main"; templateId: string };
type FoodTaste = { id: FoodTasteId; label: string; ingredient: string };

export const MEAL_TASTES: MealTaste[] = [
  { id: "porridge", label: "Porridge", group: "breakfast", templateId: "porridge-bowl" },
  { id: "overnight_oats", label: "Overnight oats", group: "breakfast", templateId: "overnight-oats" },
  { id: "yogurt_bowl", label: "Yogurt and fruit", group: "breakfast", templateId: "yogurt-fruit-bowl" },
  { id: "eggs_on_toast", label: "Eggs on toast", group: "breakfast", templateId: "scrambled-eggs-toast" },
  { id: "peanut_butter_toast", label: "Peanut butter toast", group: "breakfast", templateId: "nut-butter-toast" },
  { id: "tofu_scramble", label: "Tofu scramble", group: "breakfast", templateId: "tofu-scramble" },
  { id: "stir_fries", label: "Stir-fries", group: "main", templateId: "stir-fry" },
  { id: "curries", label: "Curries", group: "main", templateId: "legume-curry" },
  { id: "roasts", label: "Roast and veg", group: "main", templateId: "roast-plate" },
  { id: "bowls", label: "Rice and grain bowls", group: "main", templateId: "grain-bowl" },
  { id: "salads", label: "Salads", group: "main", templateId: "protein-salad" },
];

export const FOOD_TASTES: FoodTaste[] = [
  { id: "chicken", label: "Chicken", ingredient: "chicken breast" },
  { id: "turkey", label: "Turkey", ingredient: "turkey breast" },
  { id: "beef", label: "Beef", ingredient: "beef mince" },
  { id: "salmon", label: "Salmon", ingredient: "salmon" },
  { id: "tuna", label: "Tuna", ingredient: "tuna" },
  { id: "white_fish", label: "White fish", ingredient: "cod" },
  { id: "prawns", label: "Prawns", ingredient: "shrimp" },
  { id: "eggs", label: "Eggs", ingredient: "egg" },
  { id: "tofu", label: "Tofu", ingredient: "tofu" },
  { id: "lentils", label: "Lentils", ingredient: "lentils" },
  { id: "chickpeas", label: "Chickpeas", ingredient: "chickpeas" },
];

export type TasteOption = { id: TasteId; label: string };
export type TasteGroup = { key: "breakfast" | "main" | "food"; title: string; options: TasteOption[]; hint?: string };

function defFor(ingredient: string) {
  return INGREDIENT_CATALOG.find((d) => d.name === ingredient);
}

/** Meat, for someone who eats fish but not meat. The engine has no pescatarian flag of its own. */
function eatsNoMeat(hard: HardDietConstraints): boolean {
  return hard.dietaryPreferences.includes("pescatarian");
}

function foodAllowed(food: FoodTaste, hard: HardDietConstraints): boolean {
  const def = defFor(food.ingredient);
  if (!def || !dietAllows(def, hard)) return false;
  return !(eatsNoMeat(hard) && def.proteinAxis === "meat");
}

/** Every required role that names its ingredients still has one this diet allows. */
function templateAllowed(template: MealTemplate, hard: HardDietConstraints): boolean {
  return template.slots.every((slot) => {
    if (!slot.required || !slot.only) return true;
    return slot.only.some((name) => {
      const def = defFor(name);
      return Boolean(def && dietAllows(def, hard));
    });
  });
}

function mealAllowed(meal: MealTaste, hard: HardDietConstraints): boolean {
  const slots: GoalMealSlot[] = meal.group === "breakfast" ? ["breakfast"] : ["lunch", "dinner"];
  return slots.some((slot) =>
    templatesFor(slot, hard).some((t) => t.id === meal.templateId && templateAllowed(t, hard)),
  );
}

/**
 * Tofu scramble is one of the few high-protein breakfasts without eggs, yogurt
 * or bread, so it matters on those diets. Everyone else was getting it by
 * default, twice in a starter set, because it fits a protein target so well.
 */
function needsTofuScramble(hard: HardDietConstraints): boolean {
  return Boolean(hard.vegan || hard.dairyFree || hard.glutenFree);
}

/** What the screen offers, without anything the person's diet rules out. */
export function tasteGroups(hard: HardDietConstraints): TasteGroup[] {
  const meals = (group: MealTaste["group"]) =>
    MEAL_TASTES.filter((m) => m.group === group && mealAllowed(m, hard))
      .filter((m) => m.id !== "tofu_scramble" || needsTofuScramble(hard))
      .map(({ id, label }) => ({ id, label }));
  const meatFree = Boolean(hard.vegan || hard.vegetarian);
  const groups: TasteGroup[] = [
    { key: "breakfast", title: "Breakfasts", options: meals("breakfast") },
    { key: "main", title: "Lunches and dinners", options: meals("main") },
    {
      key: "food",
      title: meatFree ? "Protein" : "Meat, fish and other protein",
      options: FOOD_TASTES.filter((f) => foodAllowed(f, hard)).map(({ id, label }) => ({ id, label })),
      hint: meatFree ? undefined : "Pick any of these and we’ll leave out the meat and fish you don’t pick.",
    },
  ];
  return groups.filter((g) => g.options.length > 0);
}

/** Picks as sent by the browser: known ids this diet allows, no repeats. */
export function cleanTastes(input: unknown, hard: HardDietConstraints): TasteId[] {
  if (!Array.isArray(input)) return [];
  const allowed = new Set<string>(tasteGroups(hard).flatMap((g) => g.options.map((o) => o.id)));
  return [...new Set(input)].filter((id): id is TasteId => typeof id === "string" && allowed.has(id));
}

/** What one starter recipe should be made of. All optional; empty means "anything the diet allows". */
export type SlotTaste = {
  templateId?: string;
  proteinName?: string;
  /** Never used, whatever else has to give. */
  avoidProteinNames?: string[];
  avoidTemplateIds?: string[];
};

/**
 * How many of a starter set's lunches and dinners one food can be. A picked food
 * is one someone likes, not one they want twice a day, and the planner uses each
 * main up to twice a week.
 */
const MAX_SHARE: Record<number, number> = { 1: 0.5, 2: 0.375 };
/**
 * Salmon is the only oily fish here. The NHS advises no more than four portions
 * a week (two for anyone who might become pregnant), so two recipes at most.
 */
const MAX_RECIPES: Partial<Record<FoodTasteId, number>> = { salmon: 2 };
/** The same dish with the same food twice is as far as it goes before they read as copies. */
const MAX_SAME_PAIR = 2;

function proteinFits(template: MealTemplate, ingredient: string): boolean {
  const slot = template.slots.find((s) => s.role === "protein");
  if (!slot) return true;
  if (slot.only && !slot.only.includes(ingredient)) return false;
  return !slot.not?.includes(ingredient);
}

/**
 * Turns the picks into one instruction per starter recipe.
 *
 * - Two or more breakfasts (or mains) picked: only those are used, in turn.
 *   Just one: every other recipe, or the week would be the same dish daily.
 * - Foods are shared out evenly over the lunches and dinners, up to a limit
 *   each; what's left over is anything the diet allows. Once any food is
 *   picked, meat and fish that weren't are left out for good: someone who taps
 *   chicken and eggs shouldn't open a week with prawns in it.
 */
export function tastesForSlots(
  slots: Pick<BulkFillSlotPlan, "mealSlot">[],
  picks: TasteId[],
  hard: HardDietConstraints,
): SlotTaste[] {
  const picked = new Set<string>(picks);
  const foods = FOOD_TASTES.filter((f) => picked.has(f.id) && foodAllowed(f, hard));
  const isMeatOrFish = (axis: ProteinAxis | undefined) => axis === "meat" || axis === "fish";
  const avoidProteinNames = FOOD_TASTES.filter((f) => {
    const axis = defFor(f.ingredient)?.proteinAxis;
    if (eatsNoMeat(hard) && axis === "meat") return true;
    return foods.length > 0 && isMeatOrFish(axis) && !picked.has(f.id);
  }).map((f) => f.ingredient);

  const mainCount = slots.filter((s) => s.mealSlot === "lunch" || s.mealSlot === "dinner").length;
  const limitFor = (f: FoodTaste) =>
    Math.min(MAX_RECIPES[f.id] ?? mainCount, Math.ceil(mainCount * (MAX_SHARE[foods.length] ?? 1)));

  const seen: Record<GoalMealSlot, number> = { breakfast: 0, lunch: 0, dinner: 0, snack: 0 };
  const foodUses = new Map<string, number>();
  const pairUses = new Map<string, number>();
  const count = (m: Map<string, number>, key: string) => m.get(key) ?? 0;

  return slots.map(({ mealSlot }) => {
    const round = seen[mealSlot];
    seen[mealSlot] += 1;
    if (mealSlot === "snack") return {};

    const isMain = mealSlot !== "breakfast";
    const taste: SlotTaste = {};
    if (isMain) {
      // A food at its limit is off the table for the rest of the set too.
      const full = foods.filter((f) => count(foodUses, f.id) >= limitFor(f)).map((f) => f.ingredient);
      const avoid = [...avoidProteinNames, ...full];
      if (avoid.length) taste.avoidProteinNames = avoid;
    } else if (!needsTofuScramble(hard)) {
      taste.avoidTemplateIds = ["tofu-scramble"];
    }
    const templates = MEAL_TASTES.filter((m) => m.group === (isMain ? "main" : "breakfast") && picked.has(m.id))
      .map((m) => templatesFor(mealSlot, hard).find((t) => t.id === m.templateId))
      .filter((t): t is MealTemplate => t != null && templateAllowed(t, hard));
    // Dinners start one along from lunches, so the two don't pair up the same way.
    const turn = round + (mealSlot === "dinner" ? 1 : 0);
    const inTurn = templates.map((_, i) => templates[(turn + i) % templates.length]!);
    const dishes = templates.length === 1 && round % 2 === 1 ? [] : inTurn;
    if (!isMain) {
      if (dishes[0]) taste.templateId = dishes[0].id;
      return taste;
    }

    // Least used first; ties keep the order on screen.
    const available = foods
      .filter((f) => count(foodUses, f.id) < limitFor(f))
      .sort((a, b) => count(foodUses, a.id) - count(foodUses, b.id));
    if (!available.length) {
      if (dishes[0]) taste.templateId = dishes[0].id;
      return taste;
    }

    // The least used food in the first picked dish that takes it (a curry can't
    // take beef). No dish does: keep the food and let the dish go, since a food
    // someone didn't choose is worse than a dish they didn't.
    const food = available[0]!;
    const dish = dishes.find(
      (t) => proteinFits(t, food.ingredient) && count(pairUses, `${t.id}:${food.id}`) < MAX_SAME_PAIR,
    );
    if (dish) {
      taste.templateId = dish.id;
      pairUses.set(`${dish.id}:${food.id}`, count(pairUses, `${dish.id}:${food.id}`) + 1);
    }
    foodUses.set(food.id, count(foodUses, food.id) + 1);
    taste.proteinName = food.ingredient;
    return taste;
  });
}
