import type { MealType } from "@/types";
import {
  classifyRecipeMealType,
  excludeFromMainMealSlots,
  getMealTypeMultiplier,
  heuristicSnackCandidatePool,
  suitableForBreakfastSlot,
  suitableForBreakfastSlotRelaxed,
} from "@/lib/planner/meal-slot-eligibility";
import { dailyCalorieHalfBand, isWithinDailyCalorieBand } from "@/lib/planner/calorie-bands";
import { proteinFloorForTarget } from "@/lib/planner/plan-calorie-tuning";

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
  /** Used to prefer a recipe that doesn't push the day over its carbs. Unknown is fine. */
  carbs?: number | null;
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
  dayOtherCarbs?: number;
  dailyCarbTarget?: number | null;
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

/** A day outside its calorie range may still change this much per meal, as a share of the meal aimed for. */
const LOOSE_MEAL_BAND = 0.15;
/** Share of the old meal's protein a replacement may fall short by, on a day already short. */
const PROTEIN_SLACK = 0.1;
/** A dish this alike by name isn't the "something different" a swap is for. */
export const TOO_ALIKE = 0.6;

/**
 * Least protein the replacement needs: enough to keep a day that reaches its
 * protein there, or about what the old meal had on a day that doesn't.
 */
export function swapProteinFloor(ctx: SwapContext): number {
  const current = ctx.currentProtein ?? 0;
  if (!ctx.dailyProteinTarget || ctx.dailyProteinTarget <= 0) return 0;
  const dayFloor = proteinFloorForTarget(ctx.dailyProteinTarget);
  if (ctx.dayOtherProtein + current >= dayFloor) return Math.max(0, dayFloor - ctx.dayOtherProtein);
  return current * (1 - PROTEIN_SLACK);
}

/**
 * Whether this recipe leaves the day where the plan put it: still inside the
 * calorie range the planner builds to, and still reaching its protein.
 *
 * A user swapped a meal and got one that took the day out of its calories,
 * followed by warnings about it (1 Jan 2027). Ranking alone always returned
 * the closest miss, so a swap needs to know when nothing actually fits.
 *
 * On a day already outside its range (half-planned, or edited by hand) the
 * range can't be kept, so the meal has to stay close to the one aimed for.
 */
export function swapKeepsDay(r: Pick<SwapCandidate, "calories" | "protein">, ctx: SwapContext): boolean {
  const kcal = r.calories ?? 0;
  if (kcal <= 0) return false;
  if ((r.protein ?? 0) < swapProteinFloor(ctx)) return false;
  const daily = ctx.dailyCalorieTarget && ctx.dailyCalorieTarget > 0 ? ctx.dailyCalorieTarget : null;
  if (daily && ctx.currentCalories && isWithinDailyCalorieBand(ctx.dayOtherCalories + ctx.currentCalories, daily)) {
    return isWithinDailyCalorieBand(ctx.dayOtherCalories + kcal, daily);
  }
  const aim = swapTargets(ctx).kcal;
  const room = Math.min(dailyCalorieHalfBand(daily ?? 2000), Math.max(50, aim * LOOSE_MEAL_BAND));
  return Math.abs(kcal - aim) <= room;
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
/** Cost of going over the day's carbs, per share of the carb target it goes over by. */
const CARBS_OVER_COST = 1;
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
  const carbsOver =
    ctx.dailyCarbTarget && ctx.dailyCarbTarget > 0 && r.carbs != null
      ? Math.max(0, (ctx.dayOtherCarbs ?? 0) + r.carbs - ctx.dailyCarbTarget) / ctx.dailyCarbTarget
      : 0;
  const weekUses = ctx.weekUseCount.get(r.id) ?? 0;
  const sameDay = ctx.dayRecipeIds.includes(r.id) ? 1 : 0;
  const nearbyDay = ctx.nearbyDayRecipeIds?.includes(r.id) ? 1 : 0;
  const slotFit = getMealTypeMultiplier(classifyRecipeMealType(r.name, r.ingredientNames), ctx.mealType);
  const words = dishWords(r.name);
  const likeness = avoid.reduce((max, a) => Math.max(max, dishSimilarity(words, a)), 0);
  return (
    kcalOff +
    proteinShort * 1.5 +
    carbsOver * CARBS_OVER_COST +
    weekUses * WEEK_USE_COST +
    sameDay * 0.6 +
    nearbyDay * NEARBY_DAY_COST +
    (1 - slotFit) * 0.3 +
    likeness * 0.8
  );
}

/**
 * Every recipe that could replace the meal, best first: those that keep the
 * day on target, then the rest. Empty when nothing in the library fits the slot.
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
    .map((r) => ({ r, off: swapKeepsDay(r, ctx) ? 0 : 1, score: swapScore(r, ctx, target, avoid) }))
    .sort((a, b) => a.off - b.off || a.score - b.score || a.r.name.localeCompare(b.r.name) || a.r.id.localeCompare(b.r.id))
    .map(({ r }) => r);
}

export function pickSwapRecipe(pool: readonly SwapCandidate[], ctx: SwapContext): SwapCandidate | null {
  return rankSwapCandidates(pool, ctx)[0] ?? null;
}

/**
 * True when the library's best pick is good enough to serve as it is. False
 * means a recipe should be made for the gap instead: nothing keeps the day on
 * target, or the best that does is already on this day's plan or is close to
 * the same dish again.
 */
export function swapPickFits(pick: SwapCandidate | null, ctx: SwapContext, avoidNames: string[] = []): boolean {
  if (!pick || !swapKeepsDay(pick, ctx) || ctx.dayRecipeIds.includes(pick.id)) return false;
  const words = dishWords(pick.name);
  return !avoidNames.some((n) => dishSimilarity(words, dishWords(n)) >= TOO_ALIKE);
}
