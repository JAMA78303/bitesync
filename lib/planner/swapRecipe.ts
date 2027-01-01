import {
  dishSimilarity,
  dishWords,
  swapKeepsDay,
  swapProteinFloor,
  swapTargets,
  TOO_ALIKE,
  type SwapCandidate,
  type SwapContext,
} from "@/lib/planner/swap";
import { recipeMatchesPlannerSlot } from "@/lib/planner/meal-slot-eligibility";
import {
  planBulkFillBatch,
  type ExistingLibrarySnapshot,
  type HardDietConstraints,
} from "@/lib/recipes/bulkFillLibrary";
import { generateHybridRecipeDraft, type HybridRecipeDraft } from "@/lib/recipes/hybridRecipeEngine";

/** Tries before settling for the library's closest recipe. Each takes well under a second once foods are cached. */
const MAX_ATTEMPTS = 8;
/** Someone is waiting on the button, so stop looking after this long. */
const TIME_LIMIT_MS = 8000;

/**
 * Makes a recipe that fits the gap a swap leaves, when nothing in the library
 * does: the engine behind the starter recipes, aimed at this meal's calories
 * and protein instead of the slot's usual share. Templates only, so no AI cost.
 *
 * Returns null unless the recipe really keeps the day on target; the caller
 * then falls back to the library. Nothing is saved here.
 */
export async function makeSwapRecipe(opts: {
  ctx: SwapContext;
  hard: HardDietConstraints;
  existing: ExistingLibrarySnapshot;
  /** Names of the meal being swapped and any already swapped past. */
  avoidNames: string[];
  seed: number;
}): Promise<HybridRecipeDraft | null> {
  const { ctx, hard } = opts;
  const target = { kcal: swapTargets(ctx).kcal, protein: Math.ceil(swapProteinFloor(ctx)) };
  const avoid = opts.avoidNames.map(dishWords);
  const counts = { breakfast: 0, lunch: 0, dinner: 0, snack: 0, [ctx.mealType]: MAX_ATTEMPTS };
  const slots = planBulkFillBatch(MAX_ATTEMPTS, hard, opts.seed, counts);
  const stopAt = Date.now() + TIME_LIMIT_MS;

  for (const slot of slots) {
    if (Date.now() > stopAt) break;
    const draft = await generateHybridRecipeDraft({
      slot,
      hard,
      targetDailyCalories: ctx.dailyCalorieTarget ?? 2000,
      mealTarget: target,
      existing: opts.existing,
      acceptedInBatch: [],
      useLlmMethod: false,
    });
    if (!draft) continue;
    const ingredientNames = draft.ingredients.map((i) => i.name);
    const fits =
      swapKeepsDay({ calories: draft.achievedCalories, protein: draft.achievedProteinG }, ctx) &&
      recipeMatchesPlannerSlot(draft.name, ingredientNames, ctx.mealType, draft.achievedCalories);
    const words = dishWords(draft.name);
    if (fits && !avoid.some((a) => dishSimilarity(words, a) >= TOO_ALIKE)) return draft;
  }
  return null;
}

/** A saved draft as the swap code sees any other recipe. */
export function draftAsCandidate(id: string, draft: HybridRecipeDraft): SwapCandidate {
  return {
    id,
    name: draft.name,
    calories: draft.achievedCalories,
    protein: draft.achievedProteinG,
    ingredientNames: draft.ingredients.map((i) => i.name),
    dietWarningCount: 0,
  };
}
