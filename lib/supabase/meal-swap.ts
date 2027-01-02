/**
 * Swap and "Don't suggest this again" on planned meals. Not a Server Action
 * module: clients import the wrappers in meal-plan-actions.ts, which check
 * planning access first.
 */
import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/supabase/profile";
import { fetchRecipeNutritionMap } from "@/lib/supabase/recipe-nutrition-query";
import { selectAllPages } from "@/lib/supabase/selectAllPages";
import { toUserFacingError } from "@/lib/errors/userFacing";
import { pickSwapRecipe, swapPickFits, type SwapCandidate, type SwapContext } from "@/lib/planner/swap";
import { draftAsCandidate, makeSwapRecipe } from "@/lib/planner/swapRecipe";
import { isWithinDailyCalorieBand } from "@/lib/planner/calorie-bands";
import { initialDietaryPreferencesFromProfile } from "@/lib/dietary/constraints";
import { hardConstraintsFromPreferences } from "@/lib/recipes/bulkFillLibrary";
import { insertGeneratedRecipe } from "@/lib/recipes/saveGeneratedRecipe";
import { canCreateRecipe } from "@/lib/subscription";
import { recipeDietWarnings, type ProfileDietPrefs } from "@/lib/utils/diet";
import { deriveNutritionTargets, getDailyCalorieTarget, getDailyProteinTarget } from "@/lib/utils/nutrition-targets";
import type { MealType } from "@/types";

/** One planned meal a swap changed, with what it was, so Undo can put it back. */
export type SwapChange = {
  entryId: string;
  previousRecipeId: string;
  /**
   * Set when nothing could replace the meal and it was taken off the plan
   * instead; Undo puts the row back where it was.
   */
  removedFrom?: { mealPlanId: string; dayOfWeek: number; mealType: MealType; slotIndex: number };
};

export type SwapMealResult =
  | { error: string }
  | {
      success: true;
      /** What the swapped meal now is. Null when it was taken off the plan. */
      replacement: { recipeId: string; name: string; calories: number | null; protein: number | null } | null;
      previousName: string;
      changes: SwapChange[];
      /** Set by "Don't suggest this again": the recipe moved to Archived. */
      archivedRecipeId: string | null;
      /** Recipes made for this swap because nothing in the library fitted. Undo takes them away again. */
      createdRecipeIds: string[];
      /** The day's totals with the new meal, for the message. Null without a calorie target. */
      day: { calories: number; calorieTarget: number; protein: number; onTarget: boolean } | null;
      /** The weeks it changed: one, or more with "Don't suggest this again". */
      mealPlanIds: string[];
    };

type EntryRow = {
  id: string;
  meal_plan_id: string;
  recipe_id: string | null;
  day_of_week: number;
  meal_type: MealType;
  slot_index: number | null;
  quick_add_calories: number | null;
  eaten_at: string | null;
  skipped_at: string | null;
};

/**
 * Most recipes one press may make. "Don't suggest this again" can replace a
 * meal on many days; after this the library's closest recipe is used.
 */
const MAX_NEW_RECIPES = 2;

const ENTRY_COLUMNS =
  "id, meal_plan_id, recipe_id, day_of_week, meal_type, slot_index, quick_add_calories, eaten_at, skipped_at";

export async function loadSwapPool(
  supabase: SupabaseClient,
  userId: string,
  dietPrefs: ProfileDietPrefs | null,
): Promise<{ pool: SwapCandidate[]; byId: Map<string, SwapCandidate> }> {
  const { data: recipes, error } = await supabase
    .from("recipes")
    .select("id,name,fits_vegetarian,fits_vegan,fits_gluten_free")
    .eq("user_id", userId)
    .is("archived_at", null);
  if (error) throw new Error(error.message);
  const rows = (recipes ?? []) as {
    id: string;
    name: string;
    fits_vegetarian: boolean | null;
    fits_vegan: boolean | null;
    fits_gluten_free: boolean | null;
  }[];
  const ids = rows.map((r) => r.id);
  if (!ids.length) return { pool: [], byId: new Map() };

  const [nutrition, ingredientRows] = await Promise.all([
    fetchRecipeNutritionMap(supabase, ids, { fillMissing: false }),
    selectAllPages<{ recipe_id: string; name: string | null }>((from, to) =>
      supabase.from("recipe_ingredients").select("recipe_id,name").in("recipe_id", ids).order("id").range(from, to),
    ),
  ]);
  const ingredientNames = new Map<string, string[]>();
  for (const row of ingredientRows) {
    const list = ingredientNames.get(row.recipe_id) ?? [];
    list.push(String(row.name ?? ""));
    ingredientNames.set(row.recipe_id, list);
  }

  const pool = rows.map((r) => {
    const n = nutrition.get(r.id);
    return {
      id: r.id,
      name: r.name,
      calories: n?.calories ?? null,
      protein: n?.protein_g ?? null,
      carbs: n?.carbs_g ?? null,
      ingredientNames: ingredientNames.get(r.id) ?? [],
      dietWarningCount: dietPrefs ? recipeDietWarnings(dietPrefs, r).length : 0,
    } satisfies SwapCandidate;
  });
  return { pool, byId: new Map(pool.map((c) => [c.id, c])) };
}

/** True while a meal is still only a plan: not ticked eaten or recorded as skipped. */
function isOpen(e: EntryRow): boolean {
  return !e.eaten_at && !e.skipped_at;
}

/**
 * Replace a planned meal with the best-fitting other recipe in the library.
 *
 * With `dontSuggest`, the recipe also moves to Archived (so no plan picks it
 * again; it can be restored from Recipes) and every other open meal using it,
 * this week and in weeks already planned ahead, is swapped too. Meals already
 * ticked eaten or skipped are history and stay as they are.
 */
export async function swapPlannedMeal(
  entryId: string,
  options: { skipRecipeIds?: string[]; dontSuggest?: boolean } = {},
): Promise<SwapMealResult> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { error: "Please sign in again." };

    const { data: entryData } = await supabase
      .from("meal_plan_entries")
      .select(`${ENTRY_COLUMNS}, meal_plan:meal_plans!inner(user_id, week_start_date)`)
      .eq("id", entryId)
      .maybeSingle();
    const plan = entryData?.meal_plan as
      | { user_id?: string; week_start_date?: string }
      | { user_id?: string; week_start_date?: string }[]
      | null
      | undefined;
    const planRow = Array.isArray(plan) ? plan[0] : plan;
    if (!entryData || planRow?.user_id !== user.id) return { error: "That meal is no longer on your plan." };
    const entry = entryData as unknown as EntryRow;
    if (!entry.recipe_id) return { error: "Only recipes can be swapped. Remove this one instead." };
    if (entry.eaten_at) return { error: "This meal is ticked as eaten, so it stays." };
    if (entry.skipped_at) return { error: "This meal is recorded as skipped, so it stays." };
    const recipeId = entry.recipe_id;

    const profile = await getProfile();
    const dietPrefs: ProfileDietPrefs | null = profile
      ? {
          follows_vegetarian: Boolean(profile.follows_vegetarian),
          follows_vegan: Boolean(profile.follows_vegan),
          follows_gluten_free: Boolean(profile.follows_gluten_free),
        }
      : null;
    const { pool, byId } = await loadSwapPool(supabase, user.id, dietPrefs);
    const previousName = byId.get(recipeId)?.name ?? "This meal";

    // The weeks whose meals can change: just this one for a swap; this one and
    // every week planned after it for "Don't suggest this again".
    let planIds = [entry.meal_plan_id];
    if (options.dontSuggest && planRow?.week_start_date) {
      const { data: plans } = await supabase
        .from("meal_plans")
        .select("id")
        .eq("user_id", user.id)
        .gte("week_start_date", planRow.week_start_date);
      planIds = [...new Set([entry.meal_plan_id, ...(plans ?? []).map((p) => String(p.id))])];
    }
    const { data: entryRows, error: entriesError } = await supabase
      .from("meal_plan_entries")
      .select(ENTRY_COLUMNS)
      .in("meal_plan_id", planIds);
    if (entriesError) return { error: toUserFacingError(entriesError, "generic", "swapPlannedMeal") };
    const entries = (entryRows ?? []) as EntryRow[];

    const targets = options.dontSuggest
      ? entries.filter((e) => e.recipe_id === recipeId && isOpen(e))
      : entries.filter((e) => e.id === entry.id);
    // The meal pressed comes first, so it gets the best pick.
    targets.sort((a, b) => (a.id === entry.id ? -1 : b.id === entry.id ? 1 : 0));

    const dailyCalorieTarget = profile ? getDailyCalorieTarget(profile) : null;
    const dailyProteinTarget = profile ? getDailyProteinTarget(profile) : null;
    const dailyCarbTarget = dailyCalorieTarget ? deriveNutritionTargets(profile).carbs : null;
    const quickAddKcal = (e: EntryRow) => Number(e.quick_add_calories ?? 0) || 0;

    // Decide every replacement before writing any, updating the in-memory
    // week as we go so two swaps on one day don't pick the same recipe.
    const picks: { target: EntryRow; pick: SwapCandidate | null }[] = [];
    const createdRecipeIds: string[] = [];
    let first: { pick: SwapCandidate | null; ctx: SwapContext } | null = null;
    let archivedNames: string[] | null = null;
    for (const target of targets) {
      const week = entries.filter((e) => e.meal_plan_id === target.meal_plan_id);
      const day = week.filter((e) => e.day_of_week === target.day_of_week && e.id !== target.id && !e.skipped_at);
      const nearbyDayRecipeIds = week
        .filter((e) => Math.abs(e.day_of_week - target.day_of_week) === 1 && !e.skipped_at)
        .map((e) => e.recipe_id)
        .filter((id): id is string => Boolean(id));
      const weekUseCount = new Map<string, number>();
      for (const e of week) {
        if (e.recipe_id) weekUseCount.set(e.recipe_id, (weekUseCount.get(e.recipe_id) ?? 0) + 1);
      }
      const current = byId.get(recipeId);
      const ctx: SwapContext = {
        mealType: target.meal_type,
        currentRecipeId: recipeId,
        currentCalories: current?.calories ?? null,
        currentProtein: current?.protein ?? null,
        dayOtherCalories: day.reduce(
          (sum, e) => sum + (e.recipe_id ? (byId.get(e.recipe_id)?.calories ?? 0) : quickAddKcal(e)),
          0,
        ),
        dayOtherProtein: day.reduce((sum, e) => sum + (e.recipe_id ? (byId.get(e.recipe_id)?.protein ?? 0) : 0), 0),
        dayOtherCarbs: day.reduce((sum, e) => sum + (e.recipe_id ? (byId.get(e.recipe_id)?.carbs ?? 0) : 0), 0),
        dayRecipeIds: day.map((e) => e.recipe_id).filter((id): id is string => Boolean(id)),
        weekUseCount,
        nearbyDayRecipeIds,
        dailyCalorieTarget,
        dailyProteinTarget,
        dailyCarbTarget,
        skipRecipeIds: target.id === entry.id ? options.skipRecipeIds : undefined,
      };
      let pick = pickSwapRecipe(pool, ctx);

      // Nothing in the library keeps the day on target, so make a recipe that
      // does. Best effort: if it can't be made, the closest one is still used.
      const avoidNames = [recipeId, ...(ctx.skipRecipeIds ?? [])]
        .map((id) => byId.get(id)?.name)
        .filter((n): n is string => Boolean(n));
      if (
        dailyCalorieTarget &&
        createdRecipeIds.length < MAX_NEW_RECIPES &&
        !swapPickFits(pick, ctx, avoidNames) &&
        (await canCreateRecipe())
      ) {
        archivedNames ??= await loadArchivedNames(supabase, user.id);
        const made = await makeAndSaveRecipe(supabase, user.id, {
          ctx,
          profile,
          avoidNames,
          names: [...pool.map((c) => c.name), ...archivedNames],
        });
        if (made) {
          pool.push(made);
          byId.set(made.id, made);
          createdRecipeIds.push(made.id);
          pick = made;
        }
      }
      if (!pick && !options.dontSuggest) {
        return {
          error: "Nothing else in your library fits this meal yet. Add a recipe or two and try again.",
        };
      }
      picks.push({ target, pick });
      if (target.id === entry.id) first = { pick, ctx };
      if (pick) target.recipe_id = pick.id;
    }

    let archivedRecipeId: string | null = null;
    if (options.dontSuggest) {
      const { error } = await supabase
        .from("recipes")
        .update({ archived_at: new Date().toISOString() })
        .eq("id", recipeId)
        .eq("user_id", user.id);
      if (error) {
        await removeUnusedCreated(supabase, user.id, createdRecipeIds);
        return { error: toUserFacingError(error, "generic", "archiveRecipe") };
      }
      archivedRecipeId = recipeId;
    }

    const changes: SwapChange[] = [];
    for (const { target, pick } of picks) {
      if (pick) {
        const { error } = await supabase
          .from("meal_plan_entries")
          .update({ recipe_id: pick.id, quick_add_name: null, quick_add_calories: null })
          .eq("id", target.id);
        if (error) {
          await undoMealSwapWith(supabase, user.id, { changes, archivedRecipeId, createdRecipeIds });
          return { error: toUserFacingError(error, "generic", "swapPlannedMeal") };
        }
        changes.push({ entryId: target.id, previousRecipeId: recipeId });
      } else {
        // "Don't suggest this again" with nothing to put in its place.
        const { error } = await supabase.from("meal_plan_entries").delete().eq("id", target.id);
        if (error) {
          await undoMealSwapWith(supabase, user.id, { changes, archivedRecipeId, createdRecipeIds });
          return { error: toUserFacingError(error, "generic", "swapPlannedMeal") };
        }
        changes.push({
          entryId: target.id,
          previousRecipeId: recipeId,
          removedFrom: {
            mealPlanId: target.meal_plan_id,
            dayOfWeek: target.day_of_week,
            mealType: target.meal_type,
            slotIndex: Number(target.slot_index ?? 0),
          },
        });
      }
    }

    const replacement = first?.pick ?? null;
    const dayCalories = first ? first.ctx.dayOtherCalories + (replacement?.calories ?? 0) : 0;

    revalidatePath("/planner");
    revalidatePath("/today");
    if (archivedRecipeId || createdRecipeIds.length) revalidatePath("/recipes");

    return {
      success: true,
      replacement: replacement
        ? {
            recipeId: replacement.id,
            name: replacement.name,
            calories: replacement.calories,
            protein: replacement.protein,
          }
        : null,
      previousName,
      changes,
      archivedRecipeId,
      createdRecipeIds,
      day:
        first && dailyCalorieTarget
          ? {
              calories: Math.round(dayCalories),
              calorieTarget: Math.round(dailyCalorieTarget),
              protein: Math.round(first.ctx.dayOtherProtein + (replacement?.protein ?? 0)),
              onTarget: isWithinDailyCalorieBand(dayCalories, dailyCalorieTarget),
            }
          : null,
      mealPlanIds: [...new Set(picks.map((p) => p.target.meal_plan_id))],
    };
  } catch (err) {
    console.error("[swapPlannedMeal] failed", {
      entryId,
      error: err instanceof Error ? err.message : String(err),
    });
    return { error: toUserFacingError(err, "generic", "swapPlannedMeal") };
  }
}

/** Names moved to Archived: a dish someone asked not to see again must not be made again. */
async function loadArchivedNames(supabase: SupabaseClient, userId: string): Promise<string[]> {
  const { data } = await supabase.from("recipes").select("name").eq("user_id", userId).not("archived_at", "is", null);
  return (data ?? []).map((r) => String(r.name ?? "")).filter(Boolean);
}

async function makeAndSaveRecipe(
  supabase: SupabaseClient,
  userId: string,
  opts: {
    ctx: SwapContext;
    profile: Parameters<typeof initialDietaryPreferencesFromProfile>[0];
    avoidNames: string[];
    names: string[];
  },
): Promise<SwapCandidate | null> {
  try {
    const draft = await makeSwapRecipe({
      ctx: opts.ctx,
      hard: hardConstraintsFromPreferences(initialDietaryPreferencesFromProfile(opts.profile)),
      existing: { names: opts.names, signatures: [] },
      avoidNames: opts.avoidNames,
      seed: randomInt(0, 0x7fff_fffe) >>> 0,
    });
    if (!draft) return null;
    const saved = await insertGeneratedRecipe(supabase, userId, {
      name: draft.name,
      description: draft.description,
      ingredients: draft.ingredients,
      steps: draft.steps,
      recipeSource: "ai",
      fitsVegetarian: draft.fitsVegetarian,
      fitsVegan: draft.fitsVegan,
      fitsGlutenFree: draft.fitsGlutenFree,
    });
    return saved ? draftAsCandidate(saved.id, draft) : null;
  } catch (err) {
    console.error("[makeAndSaveRecipe] failed", { error: err instanceof Error ? err.message : String(err) });
    return null;
  }
}

/**
 * Delete recipes a swap made, when undoing it. The ids come back from the
 * browser, so only the user's own generated recipes, made in the last day and
 * on no plan, are ever deleted.
 */
async function removeUnusedCreated(supabase: SupabaseClient, userId: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { data: used, error } = await supabase.from("meal_plan_entries").select("recipe_id").in("recipe_id", ids);
  if (error) return;
  const inUse = new Set((used ?? []).map((e) => String(e.recipe_id)));
  const unused = ids.filter((id) => !inUse.has(id));
  if (!unused.length) return;
  await supabase
    .from("recipes")
    .delete()
    .in("id", unused)
    .eq("user_id", userId)
    .eq("source_type", "generated")
    .gte("created_at", new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());
}

async function undoMealSwapWith(
  supabase: SupabaseClient,
  userId: string,
  input: { changes: SwapChange[]; archivedRecipeId: string | null; createdRecipeIds?: string[] },
): Promise<{ error: string } | { success: true }> {
  const recipeIds = [
    ...new Set([...input.changes.map((c) => c.previousRecipeId), ...(input.archivedRecipeId ? [input.archivedRecipeId] : [])]),
  ];
  if (recipeIds.length) {
    const { data: owned } = await supabase.from("recipes").select("id").eq("user_id", userId).in("id", recipeIds);
    if ((owned ?? []).length !== recipeIds.length) return { error: "That recipe is no longer in your library." };
  }

  if (input.archivedRecipeId) {
    const { error } = await supabase
      .from("recipes")
      .update({ archived_at: null })
      .eq("id", input.archivedRecipeId)
      .eq("user_id", userId);
    if (error) return { error: toUserFacingError(error, "generic", "restoreRecipe") };
  }

  const kept = input.changes.filter((c) => !c.removedFrom);
  if (kept.length) {
    const { data: rows } = await supabase
      .from("meal_plan_entries")
      .select("id, meal_plan:meal_plans!inner(user_id)")
      .in(
        "id",
        kept.map((c) => c.entryId),
      );
    const ownedIds = new Set(
      (rows ?? [])
        .filter((r) => {
          const p = r.meal_plan as { user_id?: string } | { user_id?: string }[] | null;
          return (Array.isArray(p) ? p[0]?.user_id : p?.user_id) === userId;
        })
        .map((r) => String(r.id)),
    );
    for (const c of kept) {
      if (!ownedIds.has(c.entryId)) continue; // Removed since: nothing to put back.
      const { error } = await supabase
        .from("meal_plan_entries")
        .update({ recipe_id: c.previousRecipeId })
        .eq("id", c.entryId);
      if (error) return { error: toUserFacingError(error, "generic", "undoMealSwap") };
    }
  }

  const removed = input.changes.filter((c) => c.removedFrom);
  if (removed.length) {
    const planIds = [...new Set(removed.map((c) => c.removedFrom!.mealPlanId))];
    const { data: plans } = await supabase.from("meal_plans").select("id").eq("user_id", userId).in("id", planIds);
    const ownedPlans = new Set((plans ?? []).map((p) => String(p.id)));
    for (const c of removed) {
      const at = c.removedFrom!;
      if (!ownedPlans.has(at.mealPlanId)) continue;
      // If something has been put in that slot since, leave it.
      await supabase.from("meal_plan_entries").insert({
        meal_plan_id: at.mealPlanId,
        recipe_id: c.previousRecipeId,
        day_of_week: at.dayOfWeek,
        meal_type: at.mealType,
        slot_index: at.slotIndex,
      });
    }
  }
  await removeUnusedCreated(supabase, userId, (input.createdRecipeIds ?? []).slice(0, MAX_NEW_RECIPES));
  return { success: true };
}

/** Put back what a swap changed: the recipes, and the archived recipe if there was one. */
export async function undoMealSwap(input: {
  changes: SwapChange[];
  archivedRecipeId: string | null;
  createdRecipeIds?: string[];
}): Promise<{ error: string } | { success: true; mealPlanIds: string[] }> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { error: "Please sign in again." };
    const result = await undoMealSwapWith(supabase, user.id, input);
    if ("error" in result) return result;
    revalidatePath("/planner");
    revalidatePath("/today");
    if (input.archivedRecipeId || input.createdRecipeIds?.length) revalidatePath("/recipes");
    const { data: rows } = await supabase
      .from("meal_plan_entries")
      .select("meal_plan_id")
      .in(
        "id",
        input.changes.map((c) => c.entryId),
      );
    const mealPlanIds = [
      ...(rows ?? []).map((row) => String(row.meal_plan_id)),
      ...input.changes.flatMap((c) => (c.removedFrom ? [c.removedFrom.mealPlanId] : [])),
    ];
    return { ...result, mealPlanIds: [...new Set(mealPlanIds)] };
  } catch (err) {
    console.error("[undoMealSwap] failed", { error: err instanceof Error ? err.message : String(err) });
    return { error: toUserFacingError(err, "generic", "undoMealSwap") };
  }
}
