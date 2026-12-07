import type { MealType } from "@/types";
import {
  classifyRecipeMealType,
  excludeFromMainMealSlots,
  getMealTypeMultiplier,
  heuristicSnackCandidatePool,
  suitableForBreakfastSlot,
  suitableForBreakfastSlotRelaxed,
} from "@/lib/planner/meal-slot-eligibility";

/**
 * Picks the recipe that replaces a planned meal when someone presses Swap.
 *
 * Pure so it can be tested: the server action loads the library and the day,
 * this decides. The replacement should feel like the same kind of meal (fits
 * the slot and the diet) and leave the day's totals where the plan put them,
 * so a swap never quietly undoes the calories and protein the week was built
 * around.
 */

export type SwapCandidate = {
  id: string;
  name: string;
  calories: number | null;
  protein: number | null;
  ingredientNames: string[];
  /** How many of the user's diet preferences this recipe isn't marked as meeting. */
  dietWarningCount: number;
};

export type SwapContext = {
  mealType: MealType;
  /** The recipe being swapped out. Never offered back. */
  currentRecipeId: string | null;
  currentCalories: number | null;
  currentProtein: number | null;
  /** The day's other meals, not counting this one or anything skipped. */
  dayOtherCalories: number;
  dayOtherProtein: number;
  /** Recipes already on this day (any slot), so a swap doesn't double one up. */
  dayRecipeIds: readonly string[];
  /** Times each recipe appears in the week, for variety. */
  weekUseCount: ReadonlyMap<string, number>;
  /**
   * Recipes on the day before and the day after (this week only), so a swap
   * doesn't serve the dish the plan has on a neighbouring day.
   */
  nearbyDayRecipeIds?: readonly string[];
  dailyCalorieTarget: number | null;
  dailyProteinTarget: number | null;
  /**
   * Recipes already shown and swapped past on this card. Avoided while
   * anything else fits; once the library runs out they come back round.
   */
  skipRecipeIds?: readonly string[];
};

/** Share of the day a slot usually takes, when the meal being replaced has no calories. */
const SLOT_SHARE: Record<MealType, number> = {
  breakfast: 0.25,
  lunch: 0.3,
  dinner: 0.35,
  snack: 0.1,
};

/** A swap may move a meal's calories by at most this fraction to pull the day toward target. */
const MAX_NUDGE = 0.2;

export function swapTargets(ctx: SwapContext): { kcal: number; protein: number } {
  const dailyKcal = ctx.dailyCalorieTarget && ctx.dailyCalorieTarget > 0 ? ctx.dailyCalorieTarget : 2000;
  const current = ctx.currentCalories && ctx.currentCalories > 0 ? ctx.currentCalories : null;
  let kcal = current ?? dailyKcal * SLOT_SHARE[ctx.mealType];
  if (current != null && ctx.dailyCalorieTarget && ctx.dailyCalorieTarget > 0) {
    const gap = ctx.dailyCalorieTarget - (ctx.dayOtherCalories + current);
    const limit = current * MAX_NUDGE;
    kcal = current + Math.max(-limit, Math.min(limit, gap));
  }

  let protein = ctx.currentProtein && ctx.currentProtein > 0 ? ctx.currentProtein : 0;
  if (ctx.dailyProteinTarget && ctx.dailyProteinTarget > 0) {
    const share = ctx.dailyProteinTarget * SLOT_SHARE[ctx.mealType];
    if (protein === 0) protein = share;
    // A day already short on protein asks a little more of the replacement.
    const gap = ctx.dailyProteinTarget - (ctx.dayOtherProtein + protein);
    if (gap > 0) protein += Math.min(gap, protein * 0.5);
  }
  return { kcal: Math.round(kcal), protein: Math.round(protein) };
}

function slotEligible(pool: SwapCandidate[], mealType: MealType): SwapCandidate[] {
  if (mealType === "breakfast") {
    const strict = pool.filter((r) => suitableForBreakfastSlot(r.name, r.ingredientNames));
    if (strict.length) return strict;
    return pool.filter((r) => suitableForBreakfastSlotRelaxed(r.name, r.ingredientNames));
  }
  if (mealType === "snack") {
    return heuristicSnackCandidatePool(pool).candidates;
  }
  return pool.filter((r) => !excludeFromMainMealSlots(r.name, r.ingredientNames));
}

const NAME_FILLER = new Set(["with", "and", "the", "for", "style", "easy", "quick", "simple", "homemade"]);

/** The words that say what a dish is: "Boiled Eggs With Cucumber" → boiled, egg, cucumber. */
export function dishWords(name: string): Set<string> {
  const words = name
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w.length > 2 && !NAME_FILLER.has(w))
    .map((w) => (w.endsWith("oes") ? w.slice(0, -2) : w.endsWith("s") && !w.endsWith("ss") && w.length > 3 ? w.slice(0, -1) : w));
  return new Set(words);
}

/**
 * How alike two dishes are by name, 0 to 1: the share of the shorter name's
 * words the other shares. "Boiled Eggs With Cucumber" and "Egg & Cucumber
 * Snack Cups" score 0.67; "Chicken Curry With Rice" and "Tofu Stir Fry" score 0.
 */
export function dishSimilarity(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const w of a) if (b.has(w)) shared++;
  return shared / Math.min(a.size, b.size);
}

/**
 * Cost of each time the week already has a recipe. At 0.15 a closer calorie
 * fit outweighed one or two repeats, so four swaps on one week came back as
 * the same stir-fry three times (7 Dec 2026).
 */
export const WEEK_USE_COST = 0.3;
/** Cost of a recipe the plan has on the day before or after. */
export const NEARBY_DAY_COST = 0.5;

/**
 * Lower is better. Calories off target and protein short of it cost the most;
 * repeating a recipe the week already has, or one already on this day, costs
 * enough to prefer variety without overriding a much better macro fit.
 *
 * Someone pressing Swap wants something different, so a near-copy of the meal
 * being swapped (or of one already swapped past) costs too: scrambled eggs on
 * toast shouldn't come back as scrambled eggs on toast with mushrooms.
 */
function swapScore(
  r: SwapCandidate,
  ctx: SwapContext,
  target: { kcal: number; protein: number },
  avoid: Set<string>[],
): number {
  const kcal = r.calories ?? 0;
  const kcalOff = Math.abs(kcal - target.kcal) / Math.max(target.kcal, 1);
  const proteinShort = target.protein > 0 ? Math.max(0, target.protein - (r.protein ?? 0)) / target.protein : 0;
  const weekUses = ctx.weekUseCount.get(r.id) ?? 0;
  const sameDay = ctx.dayRecipeIds.includes(r.id) ? 1 : 0;
  const nearbyDay = ctx.nearbyDayRecipeIds?.includes(r.id) ? 1 : 0;
  const slotFit = getMealTypeMultiplier(classifyRecipeMealType(r.name, r.ingredientNames), ctx.mealType);
  const words = dishWords(r.name);
  const likeness = avoid.reduce((max, a) => Math.max(max, dishSimilarity(words, a)), 0);
  return (
    kcalOff +
    proteinShort * 1.5 +
    weekUses * WEEK_USE_COST +
    sameDay * 0.6 +
    nearbyDay * NEARBY_DAY_COST +
    (1 - slotFit) * 0.3 +
    likeness * 0.8
  );
}

/**
 * Every recipe that could replace the meal, best first. Empty when nothing in
 * the library fits the slot.
 */
export function rankSwapCandidates(pool: readonly SwapCandidate[], ctx: SwapContext): SwapCandidate[] {
  const others = pool.filter((r) => r.id !== ctx.currentRecipeId);
  let eligible = slotEligible(others, ctx.mealType);

  // A recipe with no calories would leave a hole in the day's totals.
  const withCalories = eligible.filter((r) => (r.calories ?? 0) > 0);
  if (withCalories.length) eligible = withCalories;

  // Recipes that match the user's diet, whenever there are any.
  const fitsDiet = eligible.filter((r) => r.dietWarningCount === 0);
  if (fitsDiet.length) eligible = fitsDiet;

  const skip = new Set(ctx.skipRecipeIds ?? []);
  const fresh = eligible.filter((r) => !skip.has(r.id));
  if (fresh.length) eligible = fresh;

  const target = swapTargets(ctx);
  const byId = new Map(pool.map((r) => [r.id, r]));
  const avoid = [ctx.currentRecipeId, ...skip]
    .map((id) => (id ? byId.get(id)?.name : undefined))
    .filter((n): n is string => Boolean(n))
    .map(dishWords);
  return eligible
    .map((r) => ({ r, score: swapScore(r, ctx, target, avoid) }))
    .sort((a, b) => a.score - b.score || a.r.name.localeCompare(b.r.name) || a.r.id.localeCompare(b.r.id))
    .map(({ r }) => r);
}

export function pickSwapRecipe(pool: readonly SwapCandidate[], ctx: SwapContext): SwapCandidate | null {
  return rankSwapCandidates(pool, ctx)[0] ?? null;
}
