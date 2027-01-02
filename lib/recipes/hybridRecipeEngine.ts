import {
  fractionForMealSlot,
  mealLabel,
  type GoalMealSlot,
} from "@/lib/ai/goal-matched-recipe";
import { composeMealFromTemplate } from "@/lib/recipes/composeMealFromTemplate";
import {
  generateFullRecipeForSlot,
  generateFullRecipeFromIngredients,
} from "@/lib/ai/generateFullRecipe";
import { generateRecipeMethodWithLLM } from "@/lib/ai/generateRecipeMethod";
import { buildDietaryConstraints } from "@/lib/dietary/constraints";
import type { RecipeIngredientInput } from "@/lib/nutrition/calculate";
import { getRecipeNutritionTotals } from "@/lib/nutrition/recipeNutritionTotals";
import {
  buildMethodStepsFromIngredients,
  formatDescriptionWithMethod,
} from "@/lib/recipes/buildMethodSteps";
import {
  dietFlagsForSlot,
  duplicateDraftOptsForAttempt,
  excludeTemplateCountForAttempt,
  isDuplicateDraft,
  normalizeRecipeName,
  type BulkFillSlotPlan,
  type ExistingLibrarySnapshot,
  type HardDietConstraints,
} from "@/lib/recipes/bulkFillLibrary";
import { inferDietLabelsFromIngredients } from "@/lib/recipes/inferDietLabels";
import {
  SNACK_MAX_CALORIES,
  SNACK_MIN_CALORIES,
} from "@/lib/planner/meal-slot-eligibility";
import { isIngredientPileSnack } from "@/lib/recipes/snackRecipeQuality";
import { stepsMentionUnlistedIngredients } from "@/lib/recipes/stepIngredientAlignment";
import { validateRecipeCoherence } from "@/lib/recipes/recipeCoherence";
import { INGREDIENT_CATALOG } from "@/lib/recipes/ingredientRoles";
import type { SlotTaste } from "@/lib/onboarding/tastes";

export type HybridRecipeDraft = {
  name: string;
  description: string;
  steps: string[];
  ingredients: RecipeIngredientInput[];
  mealSlot: GoalMealSlot;
  targetMealCalories: number;
  targetMealProteinG?: number;
  achievedCalories: number;
  achievedProteinG: number;
  fitsVegetarian: boolean;
  fitsVegan: boolean;
  fitsGlutenFree: boolean;
  source: "db" | "db+llm";
  slotLabel: string;
  templateId?: string;
  /** True when variety rules were relaxed to fill the slot. */
  varietyRelaxed?: boolean;
  /** True when calories or protein still miss the per-meal target. */
  targetMiss?: boolean;
};

export type GenerateHybridRecipeInput = {
  slot: BulkFillSlotPlan;
  hard: HardDietConstraints;
  targetDailyCalories: number;
  targetDailyProtein?: number;
  /** Size this meal directly, instead of as the slot's usual share of the day (Swap filling a gap). */
  mealTarget?: { kcal: number; protein: number };
  existing: ExistingLibrarySnapshot;
  acceptedInBatch: HybridRecipeDraft[];
  useLlmMethod?: boolean;
  /** Snack slots only: bias ingredients toward foods rich in this nutrient key. */
  microFocusKey?: string;
  /** Planner snacks: only persist when the full LLM recipe (title + steps) succeeds. */
  requireFullLlmRecipe?: boolean;
  /** What this person said they like eating (lib/onboarding/tastes.ts). */
  taste?: SlotTaste;
};

/** Headroom under SNACK_MAX_CALORIES for the scaler's closest-fit rounding. */
const SNACK_CEILING_MARGIN = 20;

const MAX_DEDUPE_RETRIES = 16;
const MAX_FORCE_FILL_ATTEMPTS = 10;
const MEAL_PROTEIN_FLOOR_RATIO = 0.95;
/**
 * Attempts that stick to a picked dish and food. After these the closest one
 * found is used even if it is short of the meal's protein (the week is what has
 * to reach its target, not each meal); with none at all, the dish goes first.
 */
const TASTE_ATTEMPTS = 8;
const TASTE_FOOD_ONLY_ATTEMPTS = 12;

const SALAD_TEMPLATE_ID = "protein-salad";

const MEAT_NAMES = INGREDIENT_CATALOG.filter((d) => d.proteinAxis === "meat").map((d) => d.name);

/** Pescatarian has no flag of its own in HardDietConstraints, so meat is ruled out by name. */
function proteinsToAvoid(input: GenerateHybridRecipeInput): string[] {
  const picked = input.taste?.avoidProteinNames ?? [];
  return input.hard.dietaryPreferences.includes("pescatarian") ? [...new Set([...picked, ...MEAT_NAMES])] : picked;
}

/**
 * Ceiling on Claude calls for one slot, across every retry path below.
 *
 * The retry loops were written when the LLM was optional decoration over a
 * deterministic template engine — a retry cost a few milliseconds of local
 * composition. With Claude actually answering, each attempt spends one or two
 * billed calls, so the 16 dedupe attempts and 10 force-fill attempts could
 * reach ~50 calls for a single recipe: ~25p and several minutes, observed.
 *
 * The retries themselves are still worth having; what they must not do is buy
 * a fresh LLM write-up every time. Past this budget the loop keeps searching
 * for a non-duplicate composition using template steps only, which is both
 * free and fast. Uniqueness rules are unchanged — only their cost is capped.
 *
 * 2, not 4, because this budget also sets a slot's worst-case latency: each
 * call is ~10s, and a batch's wall time is (recipes x slot latency / workers).
 * 2 keeps a slot near 20s, which is what puts a 40-recipe fill under a minute.
 * It buys one salvage attempt when Claude's first write-up is incoherent or
 * collides; beyond that the recipe is built from templates, which is exactly
 * what every recipe was before the LLM was switched on.
 */
const MAX_LLM_CALLS_PER_SLOT = 2;

type LlmBudget = { remaining: number; used: number; denied: number };

/** Take one call from the slot's budget. False means "generate locally instead". */
function spendLlmCall(ctx: DraftBuildContext): boolean {
  if (ctx.llmBudget.remaining <= 0) {
    ctx.llmBudget.denied += 1;
    return false;
  }
  ctx.llmBudget.remaining -= 1;
  ctx.llmBudget.used += 1;
  return true;
}

type DraftBuildContext = {
  slot: BulkFillSlotPlan;
  hard: HardDietConstraints;
  targetMealCalories: number;
  targetMealProteinG: number;
  dietaryLine: string;
  requireFullLlm: boolean;
  useLlmMethod: boolean;
  /** Shared by every context derived for this slot, so the cap is per slot. */
  llmBudget: LlmBudget;
  varietyRelaxed?: boolean;
};

async function finalizeDraft(
  ctx: DraftBuildContext,
  name: string,
  intro: string,
  steps: string[],
  ingredients: RecipeIngredientInput[],
  source: HybridRecipeDraft["source"],
  templateId?: string,
): Promise<HybridRecipeDraft | null> {
  const coherence = validateRecipeCoherence({ name, steps, ingredients });
  if (!coherence.ok) {
    console.warn(
      `[hybridRecipeEngine] coherence failed for "${name}": orphans=${coherence.orphanIngredients.join(",")} ${coherence.nameMismatch ?? ""}`,
    );
    return null;
  }

  if (
    ctx.slot.mealSlot === "snack" &&
    isIngredientPileSnack(name, ingredients, steps)
  ) {
    return null;
  }

  const description = formatDescriptionWithMethod(intro, steps);
  const { totals } = await getRecipeNutritionTotals(ingredients, { aiEnabled: true });
  const achievedCalories = Math.round(totals.calories * 10) / 10;
  const achievedProteinG = Math.round(totals.protein_g * 10) / 10;
  const inferred = inferDietLabelsFromIngredients(ingredients);

  const calMiss = Math.abs(achievedCalories - ctx.targetMealCalories) > 100;
  const proMiss =
    ctx.targetMealProteinG > 0 &&
    achievedProteinG < ctx.targetMealProteinG * MEAL_PROTEIN_FLOOR_RATIO;

  return {
    name,
    description,
    steps,
    ingredients,
    mealSlot: ctx.slot.mealSlot,
    targetMealCalories: ctx.targetMealCalories,
    targetMealProteinG: ctx.targetMealProteinG > 0 ? ctx.targetMealProteinG : undefined,
    achievedCalories,
    achievedProteinG,
    fitsVegetarian: inferred.fitsVegetarian,
    fitsVegan: inferred.fitsVegan,
    fitsGlutenFree: inferred.fitsGlutenFree,
    source,
    slotLabel: ctx.slot.label,
    templateId,
    varietyRelaxed: ctx.varietyRelaxed,
    targetMiss: calMiss || proMiss,
  };
}

async function buildDraftFromIngredients(
  ctx: DraftBuildContext,
  ingredients: RecipeIngredientInput[],
  composedName: string,
  templateId?: string,
): Promise<HybridRecipeDraft | null> {
  let name = composedName;
  const templateSteps = buildMethodStepsFromIngredients(ingredients, ctx.slot.mealSlot, {
    salad: templateId === SALAD_TEMPLATE_ID,
    dishName: composedName,
  });
  let intro = `A balanced ${mealLabel(ctx.slot.mealSlot).toLowerCase()} built from your nutrition targets and UK-style portions.`;
  let steps = templateSteps;
  let source: HybridRecipeDraft["source"] = "db";
  let workingIngredients = ingredients;
  let fullLlmRecipe = false;

  function isCoherent(recipeName: string, recipeSteps: string[], ings: RecipeIngredientInput[]): boolean {
    if (stepsMentionUnlistedIngredients(recipeSteps, ings)) return false;
    return validateRecipeCoherence({ name: recipeName, steps: recipeSteps, ingredients: ings }).ok;
  }

  if (ctx.useLlmMethod && spendLlmCall(ctx)) {
    const full = await generateFullRecipeFromIngredients({
      mealSlot: ctx.slot.mealSlot,
      seedIngredients: ingredients,
      targetCalories: ctx.targetMealCalories,
      dietaryConstraintsLine: ctx.dietaryLine,
      bannedIngredientTerms: [],
    });
    if (full && isCoherent(full.title, full.steps, full.ingredients)) {
      name = full.title;
      intro = full.description;
      steps = full.steps;
      workingIngredients = full.ingredients;
      source = "db+llm";
      fullLlmRecipe = true;
    } else if (full && isCoherent(full.title, templateSteps, full.ingredients)) {
      name = full.title;
      intro = full.description;
      steps = templateSteps;
      workingIngredients = full.ingredients;
      source = "db+llm";
      fullLlmRecipe = true;
    } else if (!ctx.requireFullLlm && spendLlmCall(ctx)) {
      const llm = await generateRecipeMethodWithLLM(
        name,
        ingredients,
        ctx.slot.mealSlot,
        ctx.dietaryLine,
      );
      if (llm && isCoherent(name, llm.steps, ingredients)) {
        intro = llm.description;
        steps = llm.steps;
        source = "db+llm";
      }
    }
  }

  if (!isCoherent(name, steps, workingIngredients) && isCoherent(composedName, templateSteps, ingredients)) {
    name = composedName;
    steps = templateSteps;
    workingIngredients = ingredients;
    source = "db";
  }

  if (!isCoherent(name, steps, workingIngredients)) {
    return null;
  }

  if (ctx.requireFullLlm && !fullLlmRecipe) {
    return null;
  }

  return finalizeDraft(ctx, name, intro, steps, workingIngredients, source, templateId);
}

function uniqueTitle(name: string, attempt: number): string {
  if (attempt <= 0) return name;
  return `${name} (${attempt + 1})`;
}

/**
 * Hybrid recipe engine: nutrition DB templates first, optional LLM for method copy.
 * Single entry point for goal-matched draft and bulk fill library.
 */
export async function generateHybridRecipeDraft(
  input: GenerateHybridRecipeInput,
): Promise<HybridRecipeDraft | null> {
  const llmBudget: LlmBudget = { remaining: MAX_LLM_CALLS_PER_SLOT, used: 0, denied: 0 };
  const startedAt = Date.now();
  const draft = await generateDraftForSlot(input, llmBudget);
  // Nothing recorded how many calls a slot actually spent, which is exactly why
  // ~50-call slots ran unnoticed until the bill showed them. `denied` above zero
  // means this slot hit the cap and finished on template steps.
  console.log("[hybridRecipe]", {
    slot: input.slot.label,
    llmCalls: llmBudget.used,
    llmDenied: llmBudget.denied,
    ms: Date.now() - startedAt,
    result: draft ? draft.source : "none",
  });
  return draft;
}

async function generateDraftForSlot(
  input: GenerateHybridRecipeInput,
  llmBudget: LlmBudget,
): Promise<HybridRecipeDraft | null> {
  const flags = dietFlagsForSlot(input.slot, input.hard);
  const fraction = fractionForMealSlot(input.slot.mealSlot);
  const rawTarget = Math.round(input.mealTarget?.kcal ?? input.targetDailyCalories * fraction);
  // The scaler lands on whichever composition is *closest* to the target, and
  // treats ±100 kcal as met. For snacks the cap is a ceiling, not a centre:
  // a target of exactly SNACK_MAX let it settle on 306 and call that fine, and
  // the planner then refused the snack it had just been given. Aim below the
  // ceiling by more than the scaler's rounding granularity so "closest" is
  // still under it.
  const targetMealCalories =
    input.slot.mealSlot === "snack"
      ? Math.min(SNACK_MAX_CALORIES - SNACK_CEILING_MARGIN, Math.max(SNACK_MIN_CALORIES, rawTarget))
      : rawTarget;
  const targetMealProteinG = input.mealTarget
    ? Math.round(input.mealTarget.protein)
    : input.targetDailyProtein
      ? Math.round(input.targetDailyProtein * fraction)
      : 0;

  const requireFullLlm = input.requireFullLlmRecipe ?? false;
  const useLlmMethod = input.useLlmMethod !== false;

  const dietaryLine = buildDietaryConstraints(input.hard.dietaryPreferences);
  const bannedTitles = [
    ...input.existing.names,
    ...input.acceptedInBatch.map((d) => d.name),
  ];
  const allExcludeTemplateIds = input.acceptedInBatch
    .map((d) => d.templateId)
    .filter((id): id is string => Boolean(id));

  const buildCtx: DraftBuildContext = {
    slot: input.slot,
    hard: input.hard,
    targetMealCalories,
    targetMealProteinG,
    dietaryLine,
    requireFullLlm,
    useLlmMethod,
    llmBudget,
  };

  const avoidProteinNames = proteinsToAvoid(input);
  const avoidTemplateIds = input.taste?.avoidTemplateIds ?? [];
  let bestForTaste: HybridRecipeDraft | null = null;

  for (let attempt = 0; attempt < MAX_DEDUPE_RETRIES; attempt++) {
    if (attempt === TASTE_ATTEMPTS && bestForTaste) return bestForTaste;
    const onlyTemplateId = attempt < TASTE_ATTEMPTS ? input.taste?.templateId : undefined;
    const onlyProteinName = attempt < TASTE_FOOD_ONLY_ATTEMPTS ? input.taste?.proteinName : undefined;
    const variantSeed =
      (input.slot.variantSeed ^ (attempt * 0x517cc1b7) ^ (attempt << 12) ^ (attempt * 0x85ebca6b)) >>> 0;
    const excludeCount = excludeTemplateCountForAttempt(attempt, allExcludeTemplateIds.length);
    const excludeTemplateIds = allExcludeTemplateIds.slice(0, excludeCount);
    const relaxProteinAxis = attempt >= 8 && flags.proteinAxis != null;

    const composed = await composeMealFromTemplate({
      targetCalories: targetMealCalories,
      mealSlot: input.slot.mealSlot,
      vegan: flags.vegan,
      vegetarian: flags.vegetarian,
      glutenFree: flags.glutenFree,
      dairyFree: flags.dairyFree,
      variantSeed,
      proteinAxis: relaxProteinAxis ? undefined : flags.proteinAxis,
      microFocusKey: input.microFocusKey,
      composedSnackOnly: input.slot.mealSlot === "snack",
      // A picked dish is meant to come round again, with other ingredients.
      excludeTemplateIds: onlyTemplateId ? [] : [...excludeTemplateIds, ...avoidTemplateIds],
      onlyTemplateId,
      onlyProteinName,
      avoidProteinNames,
    });
    if (!composed) continue;

    const draftCheck = { name: composed.name, ingredients: composed.ingredients };
    if (
      isDuplicateDraft(
        draftCheck,
        input.existing,
        input.acceptedInBatch,
        duplicateDraftOptsForAttempt(attempt),
      )
    ) {
      continue;
    }

    const draft = await buildDraftFromIngredients(
      buildCtx,
      composed.ingredients,
      composed.name,
      composed.templateId,
    );
    if (!draft) continue;

    const postLlmCheck = { name: draft.name, ingredients: draft.ingredients };
    if (
      isDuplicateDraft(
        postLlmCheck,
        input.existing,
        input.acceptedInBatch,
        duplicateDraftOptsForAttempt(attempt),
      )
    ) {
      continue;
    }

    if (
      targetMealProteinG > 0 &&
      draft.achievedProteinG < targetMealProteinG * MEAL_PROTEIN_FLOOR_RATIO &&
      attempt < MAX_DEDUPE_RETRIES - 2
    ) {
      if (
        attempt < TASTE_ATTEMPTS &&
        (onlyTemplateId || onlyProteinName) &&
        draft.achievedProteinG > (bestForTaste?.achievedProteinG ?? 0)
      ) {
        bestForTaste = draft;
      }
      continue;
    }

    return draft;
  }

  if (useLlmMethod && spendLlmCall(buildCtx)) {
    const scratch = await generateFullRecipeForSlot({
      mealSlot: input.slot.mealSlot,
      targetCalories: targetMealCalories,
      dietaryConstraintsLine: dietaryLine,
      proteinAxis: input.slot.proteinAxis,
      bannedTitles,
      variantSeed: input.slot.variantSeed ^ 0xdeadbeef,
    });
    if (scratch) {
      const norm = normalizeRecipeName(scratch.title);
      const titleTaken =
        input.existing.names.some((n) => normalizeRecipeName(n) === norm) ||
        input.acceptedInBatch.some((d) => normalizeRecipeName(d.name) === norm);
      const pile =
        input.slot.mealSlot === "snack" &&
        isIngredientPileSnack(scratch.title, scratch.ingredients, scratch.steps);
      if (!titleTaken && !pile) {
        const draft = await finalizeDraft(
          buildCtx,
          scratch.title,
          scratch.description,
          scratch.steps,
          scratch.ingredients,
          "db+llm",
        );
        if (draft) return draft;
      }
    }
  }

  // Graceful fallback: fill the slot even when uniqueness cannot be satisfied.
  for (let attempt = 0; attempt < MAX_FORCE_FILL_ATTEMPTS; attempt++) {
    const variantSeed =
      (input.slot.variantSeed ^ (attempt * 0x6c078965) ^ 0xa5a5a5a5 ^ (attempt << 8)) >>> 0;
    const composed = await composeMealFromTemplate({
      targetCalories: targetMealCalories,
      mealSlot: input.slot.mealSlot,
      vegan: flags.vegan,
      vegetarian: flags.vegetarian,
      glutenFree: flags.glutenFree,
      dairyFree: flags.dairyFree,
      variantSeed,
      proteinAxis: attempt >= 4 ? undefined : flags.proteinAxis,
      microFocusKey: input.microFocusKey,
      composedSnackOnly: input.slot.mealSlot === "snack",
      excludeTemplateIds: [...(attempt >= 2 ? [] : allExcludeTemplateIds.slice(0, 1)), ...avoidTemplateIds],
      avoidProteinNames,
    });
    if (!composed) continue;

    const fallbackCtx: DraftBuildContext = {
      ...buildCtx,
      varietyRelaxed: true,
      requireFullLlm: false,
    };

    let draft = await buildDraftFromIngredients(
      fallbackCtx,
      composed.ingredients,
      composed.name,
      composed.templateId,
    );
    if (!draft) continue;

    // Ingredient-level duplicates must never be returned: renaming one to
    // "Chicken Curry With Rice (2)" ships the same dish twice, which is exactly
    // how a library ends up with four near-identical curries.
    const isIngredientDuplicate = isDuplicateDraft(
      { name: draft.name, ingredients: draft.ingredients },
      input.existing,
      input.acceptedInBatch,
      { batchOverlap: 0.85, libraryOverlap: 0.9 },
    );
    if (isIngredientDuplicate) continue;

    // Only the title collides — the dish itself is genuinely different, so a
    // disambiguating suffix is legitimate here.
    const isNameDuplicate = isDuplicateDraft(
      { name: draft.name, ingredients: draft.ingredients },
      input.existing,
      input.acceptedInBatch,
      { nameOnly: true },
    );
    if (isNameDuplicate) {
      draft = await buildDraftFromIngredients(
        fallbackCtx,
        composed.ingredients,
        uniqueTitle(composed.name, attempt),
        composed.templateId,
      );
      if (!draft) continue;
    }

    return draft;
  }

  return null;
}
