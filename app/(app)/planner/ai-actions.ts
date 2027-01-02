"use server";

import { FRIENDLY_BY_CONTEXT, toUserFacingError } from "@/lib/errors/userFacing";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getAccess, takeAiWeekPlan } from "@/lib/subscription";
import { TRIAL_AI_PLAN_CAP } from "@/lib/billing/access";
import { syncGroceryList } from "@/lib/supabase/grocery";
import { planningAccessError } from "@/lib/supabase/meal-plans";
import { fetchRecipeNutritionMap } from "@/lib/supabase/recipe-nutrition-query";
import { getProfile } from "@/lib/supabase/profile";
import { getDailyCalorieTarget, getDailyProteinTarget } from "@/lib/utils/nutrition-targets";
import { generateMealPlan, type ClaudeMealPlanResult } from "@/lib/ai/client";
import { buildDietaryConstraints, dietaryPreferencesToLegacyFlags, parseDietaryPreferences } from "@/lib/dietary/constraints";
import {
  DEFAULT_SNACK_MICRO_PRIORITIES,
  MICRO_RICH_FOODS,
  microPrioritiesFromDeficiencies,
  scoreRecipeMicroBoost,
  type MicroPriority,
} from "@/lib/nutrition/micro-rich-foods";
import type { Sex } from "@/lib/nutrition/drv";
import { getWeeklyMicroAnalysis } from "@/lib/supabase/nutrition";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  filterPoolByUsageTier,
  recipeAvailabilityTiers,
} from "@/lib/planner/recipe-pool-availability";
import { pickLeastUsedByScore } from "@/lib/planner/recipe-variety-pick";
import { dailyCalorieBand } from "@/lib/planner/calorie-bands";
import {
  buildPlanCalorieAccuracyWarning,
  buildPlanProteinAccuracyWarning,
  buildSnackLibraryNotice,
  calorieGoalBiasFromProfile,
  dayCaloriesFromRows,
  dayProteinFromRows,
  ensureDailySnackCoverage,
  ensureDailyProteinCoverage,
  enforceDailyCalorieCeiling,
  fillSnackShortfallAsLastResort,
  plannerSlotSpecs,
  proteinFloorForTarget,
  trimSnacksIfDayOverMacroCaps,
  trimSnacksWhileDayCaloriesExceedRatio,
  tuneDayTowardCalorieBand,
  tuneWeekAvgTowardBand,
  type CalorieGoalBias,
  type PlanCalorieRow,
} from "@/lib/planner/plan-calorie-tuning";
import { autoFillSnackRecipesForPlan } from "@/lib/planner/snack-gap-fill";
import type { ProfileForTargets } from "@/lib/utils/nutrition-targets";
import {
  AI_BREAKFAST_BLOCKED,
  SNACK_MAX_CALORIES,
  SNACK_MIN_CALORIES,
  classifyRecipeMealType,
  excludeFromMainMealSlots,
  getMealTypeMultiplier,
  heuristicSnackCandidatePool,
  matchByIncludes,
  recipeMatchesPlannerSlot,
  shouldOccupyBreakfastSlot,
  suitableForBreakfastSlot,
  suitableForBreakfastSlotRelaxed,
} from "@/lib/planner/meal-slot-eligibility";
import { readSnacksPerDay, resolveSnacksPerDay } from "@/lib/planner/snack-preference";
import { describeError, markPlanRunPhase, recordPlanRun, startPlanRun, type PlanRunTrace } from "@/lib/planner/plan-run-log";
import { fixMisplacedBreakfastRecipesForDay } from "@/lib/planner/breakfast-slot-fix";
import { applyFastingDays } from "@/lib/fasting/dayPlan";
import { getFastingSettings } from "@/lib/fasting/server";
import { fastingDayCalorieTarget, fastingDayIndexes } from "@/lib/fasting/settings";
import { resolveUserToday } from "@/lib/onboarding/firstWeeks";
import { daysLeftInWeek } from "@/lib/utils/dates";

export type GoalContext = {
  calorieTarget: number | null;
  proteinTarget: number | null;
  followsVegetarian: boolean;
  followsVegan: boolean;
  followsGlutenFree: boolean;
  dairyFree?: boolean;
  allergens?: string[];
};

/** Off by default: set ENABLE_ANTHROPIC_MEAL_PLANNING=true and ANTHROPIC_API_KEY to use Claude (billable). */
function isAnthropicMealAiEnabled(): boolean {
  const v = process.env.ENABLE_ANTHROPIC_MEAL_PLANNING;
  return Boolean(process.env.ANTHROPIC_API_KEY) && (v === "true" || v === "1");
}

/**
 * A Claude failure falls back to the heuristic planner, which is the right
 * behaviour — but it used to do so in total silence. The only clue was the word
 * "Heuristic" in the success toast, so a rejected key or an unfunded Anthropic
 * account was indistinguishable from a healthy fallback and a misconfigured
 * deployment could stay broken indefinitely. Name the cause instead.
 */
function describeAiPlannerFailure(err: unknown): string {
  const status =
    typeof err === "object" && err !== null && "status" in err
      ? Number((err as { status?: unknown }).status)
      : undefined;
  const message = err instanceof Error ? err.message : String(err);
  const tail = "so your standard planner built this week instead.";

  if (status === 401 || status === 403) {
    return `AI planning is switched on, but Anthropic rejected the API key — ${tail}`;
  }
  if (status === 400 && /credit|billing|quota/i.test(message)) {
    return `AI planning is switched on, but the Anthropic account has no available credit — ${tail}`;
  }
  if (status === 429) {
    return `AI planning hit Anthropic's rate limit — ${tail} Try again shortly.`;
  }
  if (status !== undefined && status >= 500) {
    return `Anthropic was unavailable — ${tail} Try again shortly.`;
  }
  // No HTTP status means the failure happened on our side of the response —
  // parsing, validation, an unexpected shape. Say what it was: the generic
  // line sent three fixes out blind before this carried the actual error.
  const detail = err instanceof Error ? `${err.name}: ${message.slice(0, 140)}` : message.slice(0, 140);
  return `AI planning failed (${detail}) — ${tail}`;
}

type MealPlanInsertRow = {
  meal_plan_id: string;
  recipe_id: string;
  day_of_week: number;
  meal_type: "breakfast" | "lunch" | "dinner" | "snack";
  slot_index: number;
  quick_add_name: null;
  quick_add_calories: null;
};

function plannerDayFromAiIndex(selectedDays: number[], slotDay: number, index: number): number {
  if (Number.isInteger(slotDay) && slotDay >= 0 && slotDay < selectedDays.length) {
    return selectedDays[slotDay]!;
  }
  if (index < selectedDays.length) return selectedDays[index]!;
  return selectedDays[Math.max(0, selectedDays.length - 1)]!;
}

async function replacePlanDaysWithClaudePlan(
  supabase: SupabaseClient,
  userId: string,
  profile: ProfileForTargets,
  mealPlanId: string,
  selectedDays: number[],
  daysToSave: number[],
  aiPlan: ClaudeMealPlanResult,
  snackCountPerDay: number,
  allowedRecipeIds: Set<string>,
  pool: RecipeWithNutrition[],
  dailyCalorieTarget: number,
  dailyProteinTarget: number,
  goalBias: CalorieGoalBias,
  fasting: FastingWeek,
): Promise<{ error: string } | { success: true; warning?: string; snackLibraryNotice?: string }> {
  const rows: MealPlanInsertRow[] = [];
  const calById = new Map(pool.map((r) => [r.id, r.calories]));
  const proById = new Map(pool.map((r) => [r.id, r.protein]));
  const plan = aiPlan.plan.slice(0, selectedDays.length);
  for (let i = 0; i < plan.length; i += 1) {
    const p = plan[i]!;
    const dayOfWeek = plannerDayFromAiIndex(selectedDays, p.day, i);
    const push = (meal_type: MealPlanInsertRow["meal_type"], rid: string | null | undefined, slot_index: number) => {
      if (!rid || typeof rid !== "string") return;
      if (!allowedRecipeIds.has(rid)) return;
      rows.push({
        meal_plan_id: mealPlanId,
        recipe_id: rid,
        day_of_week: dayOfWeek,
        meal_type,
        slot_index,
        quick_add_name: null,
        quick_add_calories: null,
      });
    };
    push("breakfast", p.breakfast, 0);
    push("lunch", p.lunch, 0);
    push("dinner", p.dinner, 0);
    push("snack", p.snack, 0);
    if (snackCountPerDay >= 2) {
      push("snack", p.snack_b ?? null, 1);
    }
  }

  sanitizeAiPlanBreakfastSlots(rows, pool, selectedDays, mealPlanId, allowedRecipeIds);
  rebalanceInappropriateBreakfastAssignments(rows, pool, selectedDays);
  const slotGaps = { count: 0 };
  enforceAiMealSlotSeparation(rows, pool, selectedDays, allowedRecipeIds, slotGaps);

  if (!rows.length) {
    return { error: "Claude did not return any valid recipe IDs for the selected days." };
  }

  const tuneDay = (day: number) =>
    tuneDayTowardCalorieBand({
      rows: rows as PlanCalorieRow[],
      day,
      pool,
      calById,
      proById,
      mealPlanId,
      dailyTarget: dailyCalorieTarget,
      dailyProteinTarget,
      snackCountPerDay,
      allowedRecipeIds,
      goalBias,
      trimSnacksWhileOver: (r, d, maxRatio) =>
        trimSnacksWhileDayCaloriesExceedRatio(
          r as MealPlanInsertRow[],
          d,
          dailyCalorieTarget,
          calById,
          maxRatio,
          {
            proById,
            proteinFloor: proteinFloorForTarget(dailyProteinTarget),
          },
        ),
      trimSnacksIfOverMacroCaps: (r, d) =>
        trimSnacksIfDayOverMacroCaps(
          r as MealPlanInsertRow[],
          d,
          dailyCalorieTarget,
          dailyProteinTarget,
          calById,
          proById,
        ),
    });

  for (const day of selectedDays) {
    tuneDay(day);
  }
  tuneWeekAvgTowardBand(
    rows as PlanCalorieRow[],
    selectedDays,
    pool,
    calById,
    mealPlanId,
    dailyCalorieTarget,
    snackCountPerDay,
    allowedRecipeIds,
    goalBias,
    tuneDay,
  );

  await autoFillSnackRecipesForPlan({
    supabase,
    userId,
    profile,
    dailyTarget: dailyCalorieTarget,
    days: selectedDays,
    rows: rows as PlanCalorieRow[],
    pool,
    calById,
    allowedRecipeIds,
    tuneDay,
    microPriorities: DEFAULT_SNACK_MICRO_PRIORITIES,
    snackCountPerDay,
  });
  ensureDailySnackCoverage({
    rows: rows as PlanCalorieRow[],
    days: selectedDays,
    pool,
    calById,
    proById,
    mealPlanId,
    dailyTarget: dailyCalorieTarget,
    dailyProteinTarget,
    snackCountPerDay,
    allowedRecipeIds,
    snackMicroPriorities: DEFAULT_SNACK_MICRO_PRIORITIES,
    tuneDay,
  });
  tuneWeekAvgTowardBand(
    rows as PlanCalorieRow[],
    selectedDays,
    pool,
    calById,
    mealPlanId,
    dailyCalorieTarget,
    snackCountPerDay,
    allowedRecipeIds,
    goalBias,
    tuneDay,
  );
  enforceDailyCalorieCeiling({
    rows: rows as PlanCalorieRow[],
    days: selectedDays,
    pool,
    calById,
    proById,
    dailyTarget: dailyCalorieTarget,
    dailyProteinTarget,
    allowedRecipeIds,
    tuneDay,
  });
  ensureDailyProteinCoverage({
    rows: rows as PlanCalorieRow[],
    days: selectedDays,
    pool,
    calById,
    proById,
    mealPlanId,
    dailyTarget: dailyCalorieTarget,
    dailyProteinTarget,
    snackCountPerDay,
    allowedRecipeIds,
    snackMicroPriorities: DEFAULT_SNACK_MICRO_PRIORITIES,
  });
  const fastingNotice = planFastingDaysInRows(rows, pool, mealPlanId, dailyProteinTarget, fasting);

  const calorieWarning = buildPlanCalorieAccuracyWarning(
    daysJudgedOnWeekCalories(daysToSave, fasting, dailyCalorieTarget),
    rows as PlanCalorieRow[],
    calById,
    dailyCalorieTarget,
  );
  const proteinWarning = buildPlanProteinAccuracyWarning(
    daysToSave,
    rows as PlanCalorieRow[],
    proById,
    dailyProteinTarget,
  );
  const warning = [calorieWarning, proteinWarning].filter(Boolean).join(" ") || undefined;
  const snackLibraryNotice = buildSnackLibraryNotice(
    pool,
    daysToSave,
    rows as PlanCalorieRow[],
    calById,
    dailyCalorieTarget,
    snackCountPerDay,
  );

  // An empty slot needs explaining, or it reads as the planner silently failing.
  const slotGapNotice =
    slotGaps.count > 0
      ? `${slotGaps.count} slot${slotGaps.count === 1 ? " was" : "s were"} left empty — no recipe in your library suits that meal type at your calorie target. Add breakfast-style recipes (oats, eggs, yoghurt, toast) or fill those slots by hand.`
      : null;
  const combinedWarning = [warning, slotGapNotice, fastingNotice].filter(Boolean).join(" ") || undefined;

  const persisted = await persistWeeklyMealPlanRows(supabase, mealPlanId, rows, selectedDays, daysToSave);
  if ("error" in persisted) return { error: persisted.error };
  return { success: true as const, warning: combinedWarning, snackLibraryNotice };
}

type GenerateAIWeekPlanInput = {
  mealPlanId: string;
  goals: GoalContext;
  /**
   * The user's own date (YYYY-MM-DD). Days of this week before it are left as
   * they are: no meals for days that have gone, and anything ticked or logged
   * on them stays. Without it all seven days are planned.
   */
  localDate?: string;
};

/** This week's fasting days (Ramadan mode and others), and their calorie target. */
type FastingWeek = { days: number[]; kcalTarget: number };

/**
 * Re-plans the week's fasting days as suhoor, iftar and up to two late snacks
 * (lib/fasting/dayPlan.ts), after every other pass so nothing puts lunch back.
 * Returns a notice for days the library couldn't cover.
 */
function planFastingDaysInRows(
  rows: MealPlanInsertRow[],
  pool: RecipeWithNutrition[],
  mealPlanId: string,
  dailyProteinTarget: number,
  fasting: FastingWeek,
): string | undefined {
  if (!fasting.days.length) return undefined;
  const { unplanned } = applyFastingDays(rows, fasting.days, {
    pool,
    kcalTarget: fasting.kcalTarget,
    proteinTarget: dailyProteinTarget,
    maxSnacks: 2,
    makeRow: (pick, day) => ({
      meal_plan_id: mealPlanId,
      recipe_id: pick.recipe_id,
      day_of_week: day,
      meal_type: pick.meal_type,
      slot_index: pick.slot_index,
      quick_add_name: null,
      quick_add_calories: null,
    }),
  });
  if (!unplanned.length) return undefined;
  return `${unplanned.length} fasting day${unplanned.length === 1 ? " was" : "s were"} planned as normal days: your library needs a breakfast-style recipe (oats, eggs, yoghurt) for suhoor and a main meal for iftar.`;
}

/** Fasting days planned without a deficit have their own target, so the week's calorie check skips them. */
function daysJudgedOnWeekCalories(days: number[], fasting: FastingWeek, dailyCalorieTarget: number): number[] {
  return fasting.kcalTarget === dailyCalorieTarget ? days : days.filter((d) => !fasting.days.includes(d));
}

type RecipeRow = {
  id: string;
  name: string;
  fits_vegetarian: boolean | null;
  fits_vegan: boolean | null;
  fits_gluten_free: boolean | null;
};

type RecipeWithNutrition = RecipeRow & {
  calories: number;
  protein: number;
  carbs_g: number | null;
  fat_g: number | null;
  ingredientNames: string[];
};


/** Fix Claude mis-placements and fill missing breakfast rows when the library has suitable recipes. */
function sanitizeAiPlanBreakfastSlots(
  rows: MealPlanInsertRow[],
  pool: RecipeWithNutrition[],
  selectedDays: number[],
  mealPlanId: string,
  allowedRecipeIds: Set<string>,
): void {
  for (const day of selectedDays) {
    fixMisplacedBreakfastRecipesForDay(rows, day, pool);

    const hasBreakfast = rows.some((r) => r.day_of_week === day && r.meal_type === "breakfast");
    if (hasBreakfast) continue;

    const usedIds = new Set(
      rows.filter((r) => r.day_of_week === day && r.recipe_id).map((r) => r.recipe_id),
    );

    const pickFirst = (pred: (r: RecipeWithNutrition) => boolean) =>
      pool.find((r) => allowedRecipeIds.has(r.id) && !usedIds.has(r.id) && pred(r));

    const picked =
      pickFirst((r) => suitableForBreakfastSlot(r.name, r.ingredientNames ?? [])) ??
      pickFirst((r) => suitableForBreakfastSlotRelaxed(r.name, r.ingredientNames ?? [])) ??
      pickFirst((r) => {
        const cal = r.calories ?? 0;
        const ings = r.ingredientNames ?? [];
        if (cal < 100 || cal > 720) return false;
        if (matchByIncludes(ings.map((x) => x.toLowerCase().trim()), AI_BREAKFAST_BLOCKED)) return false;
        const types = classifyRecipeMealType(r.name, ings);
        return !(types.includes("lunch") || types.includes("dinner"));
      }) ??
      pool.find((r) => allowedRecipeIds.has(r.id) && !usedIds.has(r.id));

    if (picked) {
      rows.push({
        meal_plan_id: mealPlanId,
        recipe_id: picked.id,
        day_of_week: day,
        meal_type: "breakfast",
        slot_index: 0,
        quick_add_name: null,
        quick_add_calories: null,
      });
    }
  }
}

/** If breakfast holds a main (e.g. grilled chicken) but lunch/dinner holds oats/eggs, swap them. */
function rebalanceInappropriateBreakfastAssignments(
  rows: MealPlanInsertRow[],
  pool: RecipeWithNutrition[],
  selectedDays: number[],
): void {
  const meta = new Map(pool.map((r) => [r.id, r]));
  for (const day of selectedDays) {
    const bfIdx = rows.findIndex((r) => r.day_of_week === day && r.meal_type === "breakfast");
    if (bfIdx < 0) continue;
    const bfMeta = meta.get(rows[bfIdx]!.recipe_id);
    if (!bfMeta) continue;
    if (suitableForBreakfastSlot(bfMeta.name, bfMeta.ingredientNames ?? [])) continue;

    const swapIdx = rows.findIndex((r) => {
      if (r.day_of_week !== day || (r.meal_type !== "lunch" && r.meal_type !== "dinner"))
        return false;
      const m = meta.get(r.recipe_id);
      if (!m) return false;
      return suitableForBreakfastSlot(m.name, m.ingredientNames ?? []);
    });
    if (swapIdx < 0) continue;

    const tmp = rows[bfIdx]!.recipe_id;
    rows[bfIdx] = { ...rows[bfIdx]!, recipe_id: rows[swapIdx]!.recipe_id };
    rows[swapIdx] = { ...rows[swapIdx]!, recipe_id: tmp };
  }
}

/** Final guard so AI output cannot place breakfast/main recipes into the wrong slot. */
function enforceAiMealSlotSeparation(
  rows: MealPlanInsertRow[],
  pool: RecipeWithNutrition[],
  selectedDays: number[],
  allowedRecipeIds: Set<string>,
  gaps?: { count: number },
): void {
  const meta = new Map(pool.map((r) => [r.id, r]));
  const mainsPool = pool.filter((r) => !excludeFromMainMealSlots(r.name, r.ingredientNames ?? []));
  const breakfastPool = pool.filter((r) => suitableForBreakfastSlot(r.name, r.ingredientNames ?? []));
  // Rows that could not be swapped or replaced. Dropped rather than left wrong:
  // this function promises slot separation, so giving up has to mean an empty
  // slot, not a curry at breakfast.
  const unfixable: number[] = [];

  for (const day of selectedDays) {
    const used = new Set(rows.filter((r) => r.day_of_week === day).map((r) => r.recipe_id));

    for (let i = 0; i < rows.length; i += 1) {
      const row = rows[i]!;
      if (row.day_of_week !== day) continue;
      if (row.meal_type === "snack") continue;

      const current = meta.get(row.recipe_id);
      const currentOk =
        !!current &&
        recipeMatchesPlannerSlot(
          current.name,
          current.ingredientNames ?? [],
          row.meal_type,
          current.calories ?? null,
        );
      if (currentOk) continue;

      const swapIdx = rows.findIndex((candidate, ci) => {
        if (ci === i || candidate.day_of_week !== day || candidate.meal_type === "snack") return false;
        const candMeta = meta.get(candidate.recipe_id);
        if (!candMeta) return false;
        const candFitsCurrent = recipeMatchesPlannerSlot(
          candMeta.name,
          candMeta.ingredientNames ?? [],
          row.meal_type,
          candMeta.calories ?? null,
        );
        if (!candFitsCurrent) return false;
        if (!current) return true;
        return recipeMatchesPlannerSlot(
          current.name,
          current.ingredientNames ?? [],
          candidate.meal_type,
          current.calories ?? null,
        );
      });

      if (swapIdx >= 0) {
        const temp = rows[i]!.recipe_id;
        rows[i] = { ...rows[i]!, recipe_id: rows[swapIdx]!.recipe_id };
        rows[swapIdx] = { ...rows[swapIdx]!, recipe_id: temp };
        continue;
      }

      const replacementPool =
        row.meal_type === "breakfast" ? breakfastPool : mainsPool.length ? mainsPool : pool;
      const replacement = replacementPool.find(
        (r) =>
          allowedRecipeIds.has(r.id) &&
          !used.has(r.id) &&
          recipeMatchesPlannerSlot(r.name, r.ingredientNames ?? [], row.meal_type, r.calories ?? null),
      );
      if (!replacement) {
        unfixable.push(i);
        continue;
      }
      used.delete(row.recipe_id);
      rows[i] = { ...row, recipe_id: replacement.id };
      used.add(replacement.id);
    }
  }

  for (const index of [...unfixable].sort((a, b) => b - a)) {
    const dropped = rows[index];
    if (!dropped) continue;
    console.warn(
      `[ai-plan] day ${dropped.day_of_week} ${dropped.meal_type}: no suitable recipe — leaving slot empty rather than mis-slotting`,
    );
    rows.splice(index, 1);
    if (gaps) gaps.count += 1;
  }
}

/** Higher is better: overshooting calories/protein is penalised more on deficit goals. */
/** Distinct micro-rich foods for the user's priority nutrients — context for the Claude prompt. */
function microPriorityFoodList(priorities: MicroPriority[]): string[] {
  const foods = new Set<string>();
  for (const { key } of priorities) {
    for (const food of MICRO_RICH_FOODS[key] ?? []) {
      foods.add(food);
    }
  }
  return [...foods].slice(0, 12);
}

function scoreRecipeForDaySlot(
  r: RecipeWithNutrition,
  targetSlot: MealPlanInsertRow["meal_type"],
  targetCal: number,
  targetPro: number,
  microPriorities?: MicroPriority[],
  goalBias: CalorieGoalBias = "neutral",
): number {
  const cal = r.calories;
  const pro = r.protein;
  const calOver = Math.max(0, cal - targetCal);
  const calUnder = Math.max(0, targetCal - cal);
  const proOver = Math.max(0, pro - targetPro);
  const proUnder = Math.max(0, targetPro - pro);
  let baseScore: number;
  if (goalBias === "surplus") {
    baseScore = -(calOver * 2 + calUnder * 4 + proOver * 2 + proUnder * 2);
  } else if (goalBias === "deficit") {
    baseScore = -(calOver * 5 + calUnder + proOver * 3 + proUnder * 2.5);
  } else {
    baseScore = -(calOver * 3 + calUnder * 3 + proOver * 3 + proUnder * 2);
  }
  const types = classifyRecipeMealType(r.name, r.ingredientNames ?? []);
  const mult = getMealTypeMultiplier(types, targetSlot);
  baseScore *= mult;
  if (microPriorities?.length) {
    // Snacks lean into micro coverage; mains get half weight so macros stay dominant.
    const boost = scoreRecipeMicroBoost(r.ingredientNames ?? [], microPriorities);
    baseScore += targetSlot === "snack" ? boost : boost * 0.5;
  }
  if (cal > 0 && r.carbs_g != null && r.fat_g != null) {
    const carbKcal = r.carbs_g * 4;
    const fatKcal = r.fat_g * 9;
    const carbShare = carbKcal / cal;
    const fatShare = fatKcal / cal;
    if (targetSlot === "snack" && carbShare > 0.5) baseScore -= 6;
    if (fatShare > 0.45 && goalBias !== "surplus") baseScore -= 4;
  }
  return baseScore;
}

function pickRecipeWithBudgetAndUsage(
  pool: RecipeWithNutrition[],
  usedCount: Map<string, number>,
  usedOnDay: Set<string>,
  targetCal: number,
  targetPro: number,
  remainingCal: number,
  remainingPro: number,
  strictAffordableMisses: { count: number },
  breakfastGaps: { count: number },
  logCtx: { day: number; meal_type: MealPlanInsertRow["meal_type"]; slot_index: number },
  snackMicroPriorities?: MicroPriority[],
  goalBias: CalorieGoalBias = "neutral",
  prevDayPickId?: string,
): RecipeWithNutrition | null {
  const slotCalTarget = Math.max(targetCal, 0);
  const slotProTarget = Math.max(targetPro, 0);
  const effectiveCal = Math.min(slotCalTarget, Math.max(remainingCal, 0));
  const effectivePro = Math.min(slotProTarget, Math.max(remainingPro, 0));

  let poolUse: RecipeWithNutrition[] = [];
  let usageTier: ReturnType<typeof recipeAvailabilityTiers>[number] = "strict";
  for (const tier of recipeAvailabilityTiers()) {
    const tiered = filterPoolByUsageTier(pool, usedCount, usedOnDay, tier);
    if (tiered.length > 0) {
      poolUse = tiered;
      usageTier = tier;
      break;
    }
  }
  if (poolUse.length === 0) {
    console.warn(
      `[heuristic] day ${logCtx.day} ${logCtx.meal_type}#${logCtx.slot_index}: no recipe in library — slot left empty`,
    );
    return null;
  }
  if (usageTier !== "strict") {
    console.warn(
      `[heuristic] day ${logCtx.day} ${logCtx.meal_type}#${logCtx.slot_index}: relaxed usage tier to "${usageTier}"`,
    );
  }
  const poolMainMeals = poolUse.filter((r) => !excludeFromMainMealSlots(r.name, r.ingredientNames ?? []));

  const headroomKcal = 100;

  let consideredPool: RecipeWithNutrition[];

  if (logCtx.meal_type === "breakfast") {
    const strict = poolUse.filter((r) => suitableForBreakfastSlot(r.name, r.ingredientNames ?? []));
    const relaxed = poolUse.filter((r) => suitableForBreakfastSlotRelaxed(r.name, r.ingredientNames ?? []));
    const light = poolUse.filter((r) => {
      const cal = r.calories ?? 0;
      const ings = r.ingredientNames ?? [];
      if (cal < 100 || cal > 720) return false;
      if (matchByIncludes(ings.map((x) => x.toLowerCase().trim()), AI_BREAKFAST_BLOCKED)) return false;
      const types = classifyRecipeMealType(r.name, ings);
      return !(types.includes("lunch") || types.includes("dinner"));
    });
    if (strict.length) {
      consideredPool = strict;
    } else if (relaxed.length) {
      consideredPool = relaxed;
      console.warn(
        `[heuristic] day ${logCtx.day} breakfast#${logCtx.slot_index}: relaxed breakfast matcher (${relaxed.length} in pool)`,
      );
    } else if (light.length) {
      consideredPool = light;
      console.warn(
        `[heuristic] day ${logCtx.day} breakfast#${logCtx.slot_index}: light-calorie fallback (${light.length} in pool)`,
      );
    } else {
      // Previously fell back to the ENTIRE pool, which put curries and tray bakes
      // in breakfast slots. An empty slot the user can fill is better than a
      // confidently wrong one, and it matches how the snack path already behaves.
      consideredPool = [];
      breakfastGaps.count += 1;
      console.warn(
        `[heuristic] day ${logCtx.day} breakfast#${logCtx.slot_index}: no breakfast-appropriate recipe fits — leaving slot empty`,
      );
    }
  } else if (logCtx.meal_type === "snack") {
    const snackCandidates = heuristicSnackCandidatePool(poolUse);
    consideredPool = snackCandidates.candidates;
    if (snackCandidates.mode === "relaxed") {
      console.warn(
        `[heuristic] day ${logCtx.day} snack#${logCtx.slot_index}: relaxed snack matcher (${consideredPool.length} in pool)`,
      );
    } else if (snackCandidates.mode === "none") {
      console.warn(
        `[heuristic] day ${logCtx.day} snack#${logCtx.slot_index}: no snack-sized candidates (${SNACK_MIN_CALORIES}-${SNACK_MAX_CALORIES} kcal) — slot left empty`,
      );
    }
  } else {
    consideredPool = poolMainMeals.length ? poolMainMeals : poolUse;
  }

  if (consideredPool.length === 0) return null;

  const affordable = consideredPool.filter((r) => (r.calories ?? 0) <= Math.max(remainingCal - headroomKcal, 0));
  let pickPool: RecipeWithNutrition[];
  if (affordable.length > 0) {
    pickPool = affordable;
  } else {
    strictAffordableMisses.count += 1;
    pickPool = [...consideredPool]
      .sort((a, b) => (a.calories ?? 999) - (b.calories ?? 999))
      .slice(0, Math.min(logCtx.meal_type === "snack" ? 3 : 5, consideredPool.length));
    if (pickPool.length === 0) pickPool = [...consideredPool];
  }

  // Nudge away from repeating yesterday's pick in the same slot — only flips near-ties,
  // so a clearly better macro fit still wins over variety.
  const SAME_AS_YESTERDAY_PENALTY = 45;
  const scored = pickPool.map(
    (r) =>
      scoreRecipeForDaySlot(
        r,
        logCtx.meal_type,
        Math.max(effectiveCal, 1),
        Math.max(effectivePro, 0.5),
        snackMicroPriorities,
        goalBias,
      ) - (prevDayPickId && r.id === prevDayPickId ? SAME_AS_YESTERDAY_PENALTY : 0),
  );
  const tieSeed = logCtx.day * 10 + logCtx.slot_index;
  const picked = pickLeastUsedByScore(pickPool, usedCount, (r) => {
    const idx = pickPool.indexOf(r);
    return scored[idx] ?? 0;
  }, tieSeed);
  if (!picked) return null;
  usedCount.set(picked.id, (usedCount.get(picked.id) ?? 0) + 1);

  console.warn(
    `[heuristic] day ${logCtx.day} ${logCtx.meal_type}#${logCtx.slot_index}: picked "${picked.name}" (${Math.round(picked.calories)} kcal, ${Math.round(picked.protein * 10) / 10}g P)`,
  );

  return picked;
}

function mealPlanSlotKey(day: number, mealType: string, slotIndex: number): string {
  return `${day}|${mealType}|${slotIndex}`;
}

const FRIENDLY_WEEK_PLAN_FAIL = FRIENDLY_BY_CONTEXT["week-plan"];

function userFacingPlanError(technical: string, logContext: string): string {
  if (
    technical.startsWith("No meals could") ||
    technical.startsWith("Only ") ||
    technical.startsWith("Add at least")
  ) {
    console.error(`[persistWeeklyMealPlanRows] ${logContext}:`, technical);
    return technical;
  }
  return toUserFacingError(technical, "week-plan", `persistWeeklyMealPlanRows:${logContext}`);
}

/** Drop duplicate slots if the generator assigned the same day+meal+slot twice. */
function dedupeMealPlanRowsBySlot(rows: MealPlanInsertRow[]): MealPlanInsertRow[] {
  const seen = new Set<string>();
  const out: MealPlanInsertRow[] = [];
  for (const row of rows) {
    const key = mealPlanSlotKey(row.day_of_week, row.meal_type, row.slot_index ?? 0);
    if (seen.has(key)) {
      console.warn(`[persistWeeklyMealPlanRows] dropping duplicate slot ${key}`);
      continue;
    }
    seen.add(key);
    out.push(row);
  }
  return out;
}

/** Legacy DB unique key is (meal_plan_id, day_of_week, meal_type) — only one snack per day. */
function collapseRowsForLegacyUniqueConstraint(rows: MealPlanInsertRow[]): MealPlanInsertRow[] {
  const out: MealPlanInsertRow[] = [];
  const seen = new Set<string>();
  const snackByDay = new Map<number, MealPlanInsertRow>();

  for (const row of rows) {
    if (row.meal_type === "snack") {
      const existing = snackByDay.get(row.day_of_week);
      if (!existing || (row.slot_index ?? 0) < (existing.slot_index ?? 0)) {
        snackByDay.set(row.day_of_week, row);
      }
      continue;
    }
    const key = `${row.day_of_week}|${row.meal_type}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }

  for (const snack of snackByDay.values()) {
    out.push(snack);
  }
  return out;
}

function toLegacyInsertRow(row: MealPlanInsertRow) {
  return {
    meal_plan_id: row.meal_plan_id,
    recipe_id: row.recipe_id,
    day_of_week: row.day_of_week,
    meal_type: row.meal_type,
    quick_add_name: row.quick_add_name,
    quick_add_calories: row.quick_add_calories,
  };
}

/** Remove meal-plan rows not present in the newly generated week. */
async function pruneStaleMealPlanEntries(
  supabase: SupabaseClient,
  mealPlanId: string,
  keepKeys: Set<string>,
  keyFn: (day: number, mealType: string, slotIndex?: number) => string,
  daysToSave: number[],
): Promise<void> {
  const { data: existing } = await supabase
    .from("meal_plan_entries")
    .select("id, day_of_week, meal_type, slot_index")
    .eq("meal_plan_id", mealPlanId)
    .in("day_of_week", daysToSave);

  const staleIds = (existing ?? [])
    .filter((entry) => !keepKeys.has(keyFn(entry.day_of_week, entry.meal_type, entry.slot_index ?? 0)))
    .map((entry) => entry.id);

  if (staleIds.length) {
    await supabase.from("meal_plan_entries").delete().in("id", staleIds);
  }
}

async function persistWeeklyMealPlanRows(
  supabase: SupabaseClient,
  mealPlanId: string,
  rows: MealPlanInsertRow[],
  selectedDays: number[],
  /** The days to replace. The planner balances a whole week; the others keep what they have. */
  daysToSave: number[],
): Promise<{ error: string } | { success: true }> {
  const saving = new Set(daysToSave);
  const deduped = dedupeMealPlanRowsBySlot(rows).filter((row) => saving.has(row.day_of_week));

  if (!deduped.length) {
    return {
      error:
        "No meals could be planned from your recipe library. Add more varied recipes (breakfast, lighter lunches, and snack-sized options) and try again.",
    };
  }

  const daysWithMeals = new Set(deduped.map((r) => r.day_of_week));
  const expectedDays = selectedDays.filter((day) => saving.has(day)).length;
  if (daysWithMeals.size < expectedDays) {
    return {
      error: `Only ${daysWithMeals.size} of ${expectedDays} days could be filled. Add more recipes that fit breakfast, lunch, and dinner slots.`,
    };
  }

  // Clear every slot on the days being replaced.
  const { error: clearError } = await supabase
    .from("meal_plan_entries")
    .delete()
    .eq("meal_plan_id", mealPlanId)
    .in("day_of_week", daysToSave);
  if (clearError) return { error: userFacingPlanError(clearError.message, "clear") };

  const { error: insertError } = await supabase.from("meal_plan_entries").insert(deduped);
  if (!insertError) return { success: true as const };

  console.warn("[persistWeeklyMealPlanRows] modern insert failed, trying legacy schema:", insertError.message);

  // Legacy DB: unique (meal_plan_id, day_of_week, meal_type) — max one snack/day; slot_index may be absent.
  await supabase.from("meal_plan_entries").delete().eq("meal_plan_id", mealPlanId).in("day_of_week", daysToSave);

  const legacyRows = collapseRowsForLegacyUniqueConstraint(deduped).map(toLegacyInsertRow);
  const { error: legacyUpsertError } = await supabase
    .from("meal_plan_entries")
    .upsert(legacyRows, { onConflict: "meal_plan_id,day_of_week,meal_type" });

  if (!legacyUpsertError) {
    const keepKeys = new Set(legacyRows.map((r) => `${r.day_of_week}|${r.meal_type}`));
    await pruneStaleMealPlanEntries(
      supabase,
      mealPlanId,
      keepKeys,
      (day, mealType) => `${day}|${mealType}`,
      daysToSave,
    );
    return { success: true as const };
  }

  return { error: userFacingPlanError(legacyUpsertError.message, "legacy upsert") };
}

function dietaryFlagsFromProfile(profile: Awaited<ReturnType<typeof getProfile>>, goals: GoalContext) {
  const prefs = parseDietaryPreferences(profile?.dietary_preferences);
  const fromPrefs = dietaryPreferencesToLegacyFlags(prefs);
  return {
    prefs,
    dietaryConstraintsLine: buildDietaryConstraints(prefs),
    flags: {
      isVegan: fromPrefs.followsVegan || goals.followsVegan,
      isVegetarian: fromPrefs.followsVegetarian || goals.followsVegetarian,
      isGlutenFree: fromPrefs.followsGlutenFree || goals.followsGlutenFree,
      isDairyFree: fromPrefs.dairyFree || goals.dairyFree === true,
    },
  };
}

export async function generateAIWeekPlan(input: GenerateAIWeekPlanInput) {
  return runWeekPlan(input, "ai", undefined);
}

/**
 * Heuristic week fill — available on the free plan too (e.g. first-run
 * onboarding), but not once a trial has ended (runWeekPlan checks canPlan).
 */
export async function generateHeuristicWeekPlan(input: GenerateAIWeekPlanInput) {
  return runWeekPlan(input, "heuristic", { skipProCheck: true, heuristicOnly: true });
}

/**
 * Runs the planner and records the run — outcome, phase timings, tokens,
 * error — whatever path it took. The outermost catch used to swallow the
 * error into a generic "Couldn't generate your week plan": that was the one
 * path left with no detail, and it is the path an empty week points at.
 */
async function runWeekPlan(
  input: GenerateAIWeekPlanInput,
  requested: "ai" | "heuristic",
  options?: { skipProCheck?: boolean; heuristicOnly?: boolean },
) {
  // Every mode, AI or standard: a trial that ended without paying can't plan.
  // Checked before the trace, as a refused request isn't a planner run.
  const blocked = await planningAccessError();
  if (blocked) return { error: blocked };

  const trace: PlanRunTrace = { requested, mealPlanId: input.mealPlanId, startedAt: Date.now() };
  let result: Awaited<ReturnType<typeof generateAIWeekPlanInner>>;
  try {
    result = await generateAIWeekPlanInner(input, options, trace);
    if ("error" in result && result.error) {
      trace.outcome = "error";
      trace.error = trace.error ?? result.error;
    }
  } catch (err) {
    console.error(`[${requested === "ai" ? "generateAIWeekPlan" : "generateHeuristicWeekPlan"}] unexpected failure:`, err);
    trace.outcome = "error";
    trace.error = describeError(err);
    result = { error: `${FRIENDLY_WEEK_PLAN_FAIL} (${trace.error.slice(0, 160)})` };
  }
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) await recordPlanRun(supabase, user.id, trace);
  } catch (err) {
    console.warn("[plan_runs] not recorded:", describeError(err));
  }
  if (!("success" in result)) return result;
  // Planning over a week that already has a grocery list brings the list with it.
  return { ...result, groceryList: await syncGroceryList(input.mealPlanId) };
}

/** What a plan leaned towards: the nutrients that were low (labels, lowest first) and in which week. */
type MicroFocus = { labels: string[]; from: "this-week" | "last-week" };

/** The user's planned weeks in the four weeks before this one, most recent first. */
async function earlierPlannedWeeks(
  supabase: SupabaseClient,
  userId: string,
  weekStartISO: string,
): Promise<{ id: string; week_start_date: string }[]> {
  const from = new Date(`${weekStartISO}T00:00:00Z`);
  if (Number.isNaN(from.getTime())) return [];
  from.setUTCDate(from.getUTCDate() - 28);
  const { data, error } = await supabase
    .from("meal_plans")
    .select("id, week_start_date")
    .eq("user_id", userId)
    .lt("week_start_date", weekStartISO)
    .gte("week_start_date", from.toISOString().slice(0, 10))
    .order("week_start_date", { ascending: false })
    .limit(3);
  if (error) {
    console.warn("[micro] earlier weeks not loaded:", error.message);
    return [];
  }
  return (data ?? []) as { id: string; week_start_date: string }[];
}

async function generateAIWeekPlanInner(
  input: GenerateAIWeekPlanInput,
  options: { skipProCheck?: boolean; heuristicOnly?: boolean } | undefined,
  trace: PlanRunTrace,
) {
  // Pro and trial. The free plan gets the standard planner only.
  const access = await getAccess();
  if (!options?.skipProCheck && !access?.hasPro) {
    return { error: "Upgrade to Pro to generate AI weekly plans." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized" };
  await startPlanRun(supabase, user.id, trace);

  const { data: plan } = await supabase
    .from("meal_plans")
    .select("id, week_start_date")
    .eq("id", input.mealPlanId)
    .eq("user_id", user.id)
    .single();
  if (!plan) return { error: "Meal plan not found" };

  await markPlanRunPhase(supabase, trace, "load-recipes");
  const { data: recipes, error: recipesError } = await supabase
    .from("recipes")
    .select("id,name,fits_vegetarian,fits_vegan,fits_gluten_free")
    .eq("user_id", user.id)
    .is("archived_at", null)
    .order("name", { ascending: true });

  if (recipesError) return { error: userFacingPlanError(recipesError.message, "load recipes") };
  const allRecipes = (recipes ?? []) as RecipeRow[];
  if (!allRecipes.length) {
    return { error: "Add at least one recipe to your library before generating a plan." };
  }

  await markPlanRunPhase(supabase, trace, "load-nutrition");
  const nutritionMap = await fetchRecipeNutritionMap(
    supabase,
    allRecipes.map((r) => r.id),
    { fillMissing: false },
  );
  const { data: ingredientRows } = await supabase
    .from("recipe_ingredients")
    .select("recipe_id,name")
    .in("recipe_id", allRecipes.map((r) => r.id));
  const ingredientNamesByRecipe = new Map<string, string[]>();
  for (const row of ingredientRows ?? []) {
    const rid = String(row.recipe_id ?? "");
    if (!rid) continue;
    const cur = ingredientNamesByRecipe.get(rid) ?? [];
    cur.push(String(row.name ?? ""));
    ingredientNamesByRecipe.set(rid, cur);
  }
  const withNutrition = allRecipes
    .map((r) => {
      const n = nutritionMap.get(r.id);
      return {
        ...r,
        calories: n?.calories ?? 0,
        protein: n?.protein_g ?? 0,
        carbs_g: n?.carbs_g ?? null,
        fat_g: n?.fat_g ?? null,
        ingredientNames: ingredientNamesByRecipe.get(r.id) ?? [],
      };
    })
    .sort((a, b) => (b.protein - a.protein) || (b.calories - a.calories));

  // A preference now, not a calorie threshold — see lib/planner/snack-preference.
  const snackCountPerDay = resolveSnacksPerDay(
    await readSnacksPerDay(supabase, user.id),
    input.goals.calorieTarget,
  );
  const selectedDaysFullWeek = [0, 1, 2, 3, 4, 5, 6];
  const daysToSave =
    input.localDate && plan.week_start_date
      ? daysLeftInWeek(plan.week_start_date, resolveUserToday(input.localDate))
      : selectedDaysFullWeek;
  const profile = await getProfile();
  const dailyCalorieTarget = Math.round(
    Number(input.goals.calorieTarget ?? getDailyCalorieTarget(profile) ?? 2000),
  );
  const dailyProteinTarget = Math.round(
    Number(input.goals.proteinTarget ?? getDailyProteinTarget(profile) ?? 120),
  );
  const goalBias = calorieGoalBiasFromProfile(profile);
  // Ramadan mode and other fasting days in this week. Before the table exists
  // (or with no settings) there are none, and the week plans exactly as before.
  const fastingSettings = await getFastingSettings(supabase, user.id);
  const fasting: FastingWeek = {
    days: plan.week_start_date ? fastingDayIndexes(fastingSettings, plan.week_start_date) : [],
    kcalTarget: fastingDayCalorieTarget(profile, fastingSettings, dailyCalorieTarget),
  };

  // The plan leans towards the vitamins and minerals that are running low: in
  // this week's meals when it's being re-planned, or in the last planned week
  // when this one is new (most people cook much the same recipes each week).
  let snackMicroPriorities: MicroPriority[] = DEFAULT_SNACK_MICRO_PRIORITIES;
  let microFocus: MicroFocus | undefined;
  const sex = profile?.sex === "male" || profile?.sex === "female" ? (profile.sex as Sex) : null;
  if (sex && plan.week_start_date) {
    await markPlanRunPhase(supabase, trace, "micro-analysis");
    const person = { sex, age: profile?.age };
    let microAnalysis = await getWeeklyMicroAnalysis(input.mealPlanId, plan.week_start_date, person);
    let from: MicroFocus["from"] = "this-week";
    if (!microAnalysis) {
      for (const week of await earlierPlannedWeeks(supabase, user.id, plan.week_start_date)) {
        microAnalysis = await getWeeklyMicroAnalysis(week.id, week.week_start_date, person);
        if (microAnalysis) {
          from = "last-week";
          break;
        }
      }
    }
    if (microAnalysis) {
      snackMicroPriorities = microPrioritiesFromDeficiencies(microAnalysis.must_hit);
      const low = microAnalysis.must_hit
        .filter((n) => n.under_target && (n.traffic === "red" || n.traffic === "amber"))
        .sort((a, b) => (a.traffic === b.traffic ? 0 : a.traffic === "red" ? -1 : 1));
      if (low.length) {
        console.warn(`[heuristic] micro priorities from ${from}:`, low.map((n) => n.key).join(", "));
        microFocus = { labels: low.slice(0, 3).map((n) => n.label), from };
      }
    }
  }

  const formattedRecipes = withNutrition.map((r) => ({
    id: r.id,
    name: r.name,
    calories: r.calories,
    protein_g: r.protein,
    carbs_g: r.carbs_g,
    fat_g: r.fat_g,
    ingredients: (r.ingredientNames ?? []).slice(0, 8),
  }));
  const microPriorityFoods = microPriorityFoodList(snackMicroPriorities);

  const allowedIds = new Set(allRecipes.map((r) => r.id));
  const dietContext = dietaryFlagsFromProfile(profile, input.goals);
  let claudeSucceeded = false;
  let claudeNotes: string | undefined;
  let heuristicWarning: string | undefined;
  let snackLibraryNotice: string | undefined;
  let claudeApplyError: string | undefined;
  let aiFallbackNotice: string | undefined;

  // Claude on Pro, and on a trial for its first TRIAL_AI_PLAN_CAP plans (each
  // one counted before the call); after that the standard planner still plans
  // the week, and says why.
  let claudeAllowed = false;
  if (!options?.heuristicOnly && access?.hasPro && isAnthropicMealAiEnabled()) {
    claudeAllowed = await takeAiWeekPlan();
    if (!claudeAllowed && access.aiCapUntil) {
      aiFallbackNotice = `You've used this trial's ${TRIAL_AI_PLAN_CAP} AI plans, so this week was planned with the standard planner.`;
    }
  }

  if (claudeAllowed) {
    const claudeStarted = Date.now();
    await markPlanRunPhase(supabase, trace, "claude");
    try {
      const aiPlan = await generateMealPlan({
        recipes: formattedRecipes,
        dailyCalorieTarget,
        dailyProteinTarget,
        daysToFill: 7,
        mealTypes: ["breakfast", "lunch", "dinner", "snack"],
        snackCountPerDay,
        dietaryFlags: dietContext.flags,
        dietaryConstraintsLine: dietContext.dietaryConstraintsLine || undefined,
        allergies: input.goals.allergens ?? [],
        microPriorityFoods,
        microPrioritySource: microFocus?.from,
        fastingDays: fasting.days,
      });
      trace.claudeMs = Date.now() - claudeStarted;
      if (aiPlan?.telemetry) {
        trace.model = aiPlan.telemetry.model;
        trace.inputTokens = aiPlan.telemetry.inputTokens;
        trace.outputTokens = aiPlan.telemetry.outputTokens;
        trace.cacheReadTokens = aiPlan.telemetry.cacheReadTokens;
        trace.stopReason = aiPlan.telemetry.stopReason;
      }
      if (aiPlan?.plan?.length) {
        const applyStarted = Date.now();
        await markPlanRunPhase(supabase, trace, "apply-claude");
        const applied = await replacePlanDaysWithClaudePlan(
          supabase,
          user.id,
          profile,
          input.mealPlanId,
          selectedDaysFullWeek,
          daysToSave,
          aiPlan,
          snackCountPerDay,
          allowedIds,
          withNutrition as RecipeWithNutrition[],
          dailyCalorieTarget,
          dailyProteinTarget,
          goalBias,
          fasting,
        );
        trace.applyMs = Date.now() - applyStarted;
        if ("success" in applied && applied.success) {
          claudeSucceeded = true;
          claudeNotes = aiPlan.notes;
          heuristicWarning = applied.warning;
          snackLibraryNotice = applied.snackLibraryNotice;
        } else if ("error" in applied) {
          claudeApplyError = applied.error;
          aiFallbackNotice =
            "The AI planner's choices couldn't be applied, so your standard planner built this week instead.";
          console.warn("[generateAIWeekPlan] Claude plan not applied:", applied.error);
        }
      } else {
        aiFallbackNotice =
          "The AI planner didn't return a usable plan, so your standard planner built this week instead.";
      }
    } catch (err) {
      trace.claudeMs = trace.claudeMs ?? Date.now() - claudeStarted;
      trace.error = describeError(err);
      console.warn("[generateAIWeekPlan] Claude planning failed, using heuristic:", err);
      aiFallbackNotice = describeAiPlannerFailure(err);
    }
  }

  if (!claudeSucceeded) {
    await markPlanRunPhase(supabase, trace, "heuristic");
    const pool = withNutrition as RecipeWithNutrition[];
    const usedCount = new Map<string, number>();
    const rows: MealPlanInsertRow[] = [];
    const calById = new Map(pool.map((r) => [r.id, r.calories]));
    const proById = new Map(pool.map((r) => [r.id, r.protein]));
    const slotPlan = plannerSlotSpecs(snackCountPerDay);
    const strictAffordableMisses = { count: 0 };
    const breakfastGaps = { count: 0 };
    const bandMax = dailyCalorieBand(dailyCalorieTarget).max;

    console.log("=== HEURISTIC RECIPE LIBRARY ===");
    console.log(
      pool.map((r) => ({
        name: r.name,
        kcal: Math.round(r.calories),
        protein_g: Math.round(r.protein * 10) / 10,
      })),
    );
    console.log("=== DAILY TARGETS (heuristic) ===", {
      kcal: dailyCalorieTarget,
      protein_g: dailyProteinTarget,
    });

    const prevDayPickBySlot = new Map<string, string>();
    for (let day = 0; day < 7; day += 1) {
      let remainingCal = bandMax;
      let remainingPro = dailyProteinTarget;
      const usedOnDay = new Set<string>();

      for (const spec of slotPlan) {
        const slotCalTarget = dailyCalorieTarget * spec.calFrac;
        const slotProTarget = dailyProteinTarget * spec.calFrac;
        const slotKey = `${spec.meal_type}#${spec.slot_index}`;
        const picked = pickRecipeWithBudgetAndUsage(
          pool,
          usedCount,
          usedOnDay,
          slotCalTarget,
          slotProTarget,
          remainingCal,
          remainingPro,
          strictAffordableMisses,
          breakfastGaps,
          { day, meal_type: spec.meal_type, slot_index: spec.slot_index },
          snackMicroPriorities,
          goalBias,
          prevDayPickBySlot.get(slotKey),
        );
        if (!picked) {
          continue;
        }
        prevDayPickBySlot.set(slotKey, picked.id);
        usedOnDay.add(picked.id);
        remainingCal -= picked.calories;
        remainingPro -= picked.protein;
        console.warn(
          `[heuristic] day ${day} after ${spec.meal_type}#${spec.slot_index}: remaining ~${Math.round(remainingCal)} kcal, ~${Math.round(remainingPro * 10) / 10}g P`,
        );
        rows.push({
          meal_plan_id: input.mealPlanId,
          recipe_id: picked.id,
          day_of_week: day,
          meal_type: spec.meal_type,
          slot_index: spec.slot_index,
          quick_add_name: null,
          quick_add_calories: null,
        });
      }

      const dayTot = dayCaloriesFromRows(rows as PlanCalorieRow[], day, calById);
      const dayProt = dayProteinFromRows(rows as PlanCalorieRow[], day, proById);
      console.warn(
        `[heuristic] day ${day}: main meals ~${Math.round(dayTot)} kcal (target ${dailyCalorieTarget}), ` +
          `~${Math.round(dayProt * 10) / 10}g P (target ${dailyProteinTarget}g)`,
      );
    }
    enforceAiMealSlotSeparation(rows, pool, selectedDaysFullWeek, allowedIds);

    const tuneDay = (day: number) =>
      tuneDayTowardCalorieBand({
        rows: rows as PlanCalorieRow[],
        day,
        pool,
        calById,
        proById,
        mealPlanId: input.mealPlanId,
        dailyTarget: dailyCalorieTarget,
        dailyProteinTarget,
        snackCountPerDay,
        allowedRecipeIds: allowedIds,
        snackMicroPriorities,
        goalBias,
        trimSnacksWhileOver: (r, d, maxRatio) =>
          trimSnacksWhileDayCaloriesExceedRatio(
            r as MealPlanInsertRow[],
            d,
            dailyCalorieTarget,
            calById,
            maxRatio,
            {
              proById,
              proteinFloor: proteinFloorForTarget(dailyProteinTarget),
            },
          ),
        trimSnacksIfOverMacroCaps: (r, d) =>
          trimSnacksIfDayOverMacroCaps(
            r as MealPlanInsertRow[],
            d,
            dailyCalorieTarget,
            dailyProteinTarget,
            calById,
            proById,
          ),
      });

    for (let day = 0; day < 7; day += 1) {
      tuneDay(day);
    }
    tuneWeekAvgTowardBand(
      rows as PlanCalorieRow[],
      selectedDaysFullWeek,
      pool,
      calById,
      input.mealPlanId,
      dailyCalorieTarget,
      snackCountPerDay,
      allowedIds,
      goalBias,
      tuneDay,
    );

    await autoFillSnackRecipesForPlan({
      supabase,
      userId: user.id,
      profile,
      dailyTarget: dailyCalorieTarget,
      days: selectedDaysFullWeek,
      rows: rows as PlanCalorieRow[],
      pool,
      calById,
      allowedRecipeIds: allowedIds,
      tuneDay,
      microPriorities: snackMicroPriorities,
      snackCountPerDay,
    });
    ensureDailySnackCoverage({
      rows: rows as PlanCalorieRow[],
      days: selectedDaysFullWeek,
      pool,
      calById,
      proById,
      mealPlanId: input.mealPlanId,
      dailyTarget: dailyCalorieTarget,
      dailyProteinTarget,
      snackCountPerDay,
      allowedRecipeIds: allowedIds,
      snackMicroPriorities,
      tuneDay,
    });
    tuneWeekAvgTowardBand(
      rows as PlanCalorieRow[],
      selectedDaysFullWeek,
      pool,
      calById,
      input.mealPlanId,
      dailyCalorieTarget,
      snackCountPerDay,
      allowedIds,
      goalBias,
      tuneDay,
      snackMicroPriorities,
    );
    enforceDailyCalorieCeiling({
      rows: rows as PlanCalorieRow[],
      days: selectedDaysFullWeek,
      pool,
      calById,
      proById,
      dailyTarget: dailyCalorieTarget,
      dailyProteinTarget,
      allowedRecipeIds: allowedIds,
      tuneDay,
    });
    ensureDailyProteinCoverage({
      rows: rows as PlanCalorieRow[],
      days: selectedDaysFullWeek,
      pool,
      calById,
      proById,
      mealPlanId: input.mealPlanId,
      dailyTarget: dailyCalorieTarget,
      dailyProteinTarget,
      snackCountPerDay,
      allowedRecipeIds: allowedIds,
      snackMicroPriorities,
    });
    fillSnackShortfallAsLastResort({
      rows: rows as PlanCalorieRow[],
      days: selectedDaysFullWeek,
      pool,
      calById,
      proById,
      mealPlanId: input.mealPlanId,
      dailyTarget: dailyCalorieTarget,
      dailyProteinTarget,
      snackCountPerDay,
      allowedRecipeIds: allowedIds,
      snackMicroPriorities,
    });
    const fastingNotice = planFastingDaysInRows(rows, pool, input.mealPlanId, dailyProteinTarget, fasting);

    const mealOrder: Record<string, number> = { breakfast: 0, lunch: 1, dinner: 2, snack: 3 };
    const nameById = new Map(pool.map((r) => [r.id, r.name]));

    console.log("=== DAY PLAN DEBUG (heuristic) ===");
    for (let d = 0; d < 7; d += 1) {
      const dayRows = rows
        .filter((r) => r.day_of_week === d && r.recipe_id)
        .sort((a, b) => {
          const ma = mealOrder[a.meal_type] ?? 9;
          const mb = mealOrder[b.meal_type] ?? 9;
          if (ma !== mb) return ma - mb;
          return (a.slot_index ?? 0) - (b.slot_index ?? 0);
        });
      const slotsLog = dayRows
        .map((r) => {
          const k = calById.get(r.recipe_id!) ?? 0;
          const nm = nameById.get(r.recipe_id!) ?? r.recipe_id;
          return `${r.meal_type}#${r.slot_index}: ${nm} (${Math.round(k)} kcal)`;
        })
        .join(" | ");
      const total = dayCaloriesFromRows(rows as PlanCalorieRow[], d, calById);
      const prot = dayProteinFromRows(rows as PlanCalorieRow[], d, proById);
      const delta = Math.round(total - dailyCalorieTarget);
      console.log(`Day ${d} (final): ${slotsLog}`);
      console.log(
        `Day ${d}: ${Math.round(total)} kcal (target: ${dailyCalorieTarget}, delta: ${delta}), ` +
          `${Math.round(prot * 10) / 10}g P (target: ${dailyProteinTarget}g)`,
      );
    }

    // Recipes are sized to the calorie target that was current when they were
    // generated, so changing goal (e.g. maintain -> weight loss) leaves a library
    // built for the old number. The planner then picks the same oversized meals
    // because nothing smaller exists, and days miss the new targets.
    const mainMeals = pool.filter((r) => !excludeFromMainMealSlots(r.name, r.ingredientNames ?? []));
    const mainCals = mainMeals.map((r) => r.calories ?? 0).filter((c) => c > 0).sort((a, b) => a - b);
    if (mainCals.length >= 4) {
      const medianMainCal = mainCals[Math.floor(mainCals.length / 2)]!;
      // Lunch and dinner are the biggest shares; if the median main is far off
      // what a slot can hold, the library is sized for a different target.
      const mainSlotTarget = dailyCalorieTarget * 0.33;
      const ratio = medianMainCal / mainSlotTarget;
      if (ratio > 1.35 || ratio < 0.7) {
        const direction = ratio > 1 ? "larger than" : "smaller than";
        const libraryNotice = `Your recipes average ${Math.round(medianMainCal)} kcal per main meal, ${direction} the ~${Math.round(mainSlotTarget)} kcal your current target allows. They were generated for a different calorie goal — regenerate your library so meals are sized to it.`;
        heuristicWarning = heuristicWarning ? `${heuristicWarning} ${libraryNotice}` : libraryNotice;
      }
    }

    const minPoolCal = Math.min(...pool.map((r) => r.calories ?? 0));
    const calorieWarning = buildPlanCalorieAccuracyWarning(
      daysJudgedOnWeekCalories(daysToSave, fasting, dailyCalorieTarget),
      rows as PlanCalorieRow[],
      calById,
      dailyCalorieTarget,
    );
    const proteinWarning = buildPlanProteinAccuracyWarning(
      daysToSave,
      rows as PlanCalorieRow[],
      proById,
      dailyProteinTarget,
    );
    heuristicWarning = [calorieWarning, proteinWarning, fastingNotice].filter(Boolean).join(" ") || undefined;
    snackLibraryNotice = buildSnackLibraryNotice(
      pool,
      daysToSave,
      rows as PlanCalorieRow[],
      calById,
      dailyCalorieTarget,
      snackCountPerDay,
    );
    if (
      strictAffordableMisses.count >= 5 ||
      (minPoolCal > dailyCalorieTarget * 0.35 &&
        daysToSave.some(
          (d) => dayCaloriesFromRows(rows as PlanCalorieRow[], d, calById) > dailyCalorieTarget * 1.1,
        ))
    ) {
      const extra =
        "Your library may need more lighter meals for days that run high — try salads, soups, or smaller portions.";
      heuristicWarning = heuristicWarning ? `${heuristicWarning} ${extra}` : extra;
    }

    // Breakfast slots are left empty rather than filled with a dinner, so say why.
    if (breakfastGaps.count > 0) {
      const breakfastNotice = `${breakfastGaps.count} breakfast slot${breakfastGaps.count === 1 ? " was" : "s were"} left empty — no breakfast-style recipe in your library fits that calorie target. Add oats, eggs, yoghurt or toast recipes, or fill them by hand.`;
      heuristicWarning = heuristicWarning ? `${heuristicWarning} ${breakfastNotice}` : breakfastNotice;
    }

    // 3 main slots/day at ≤2 uses per week needs ~10 distinct mains before repeats stop.
    const mainMealCount = pool.filter(
      (r) => !excludeFromMainMealSlots(r.name, r.ingredientNames ?? []),
    ).length;
    if (mainMealCount < 8) {
      const varietyNotice = `Your library has ${mainMealCount} main-meal recipe${mainMealCount === 1 ? "" : "s"}, so the week repeats meals — import or generate more recipes for a more varied plan.`;
      heuristicWarning = heuristicWarning ? `${heuristicWarning} ${varietyNotice}` : varietyNotice;
    }

    await markPlanRunPhase(supabase, trace, "persist");
    const persisted = await persistWeeklyMealPlanRows(
      supabase,
      input.mealPlanId,
      rows,
      selectedDaysFullWeek,
      daysToSave,
    );
    if ("error" in persisted) {
      if (claudeApplyError) {
        console.warn("[generateAIWeekPlan] Claude apply error (also failed heuristic):", claudeApplyError);
      }
      return { error: persisted.error };
    }
  }

  trace.outcome = claudeSucceeded ? "claude" : options?.heuristicOnly ? "heuristic" : "heuristic_fallback";
  trace.recipePool = withNutrition.length;
  trace.fallbackNotice = aiFallbackNotice;

  revalidatePath("/planner");
  return {
    success: true as const,
    daysPlanned: daysToSave.length,
    snackCountPerDay,
    recipePool: withNutrition.length,
    planSource: claudeSucceeded ? ("claude" as const) : ("heuristic" as const),
    notes: claudeNotes,
    heuristicWarning,
    snackLibraryNotice,
    aiFallbackNotice,
    // The vitamin and mineral check is Pro, so only Pro says what the plan leaned towards.
    microFocus: access?.hasPro ? microFocus : undefined,
  };
}
