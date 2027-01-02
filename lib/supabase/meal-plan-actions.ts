"use server";

import type { MealType } from "@/types";
import { worstSync, type GrocerySync } from "@/lib/grocery/syncNote";
import { syncGroceryList, syncGroceryLists } from "@/lib/supabase/grocery";
import {
  assignRecipeToSlot as assignRecipeToSlotImpl,
  clearWeekEntries as clearWeekEntriesImpl,
  planningAccessError,
  quickAddMeal as quickAddMealImpl,
  removeSlotEntry as removeSlotEntryImpl,
  replaceMealEntry as replaceMealEntryImpl,
  setMealEntryStatus as setMealEntryStatusImpl,
  type MealEntryStatus,
} from "@/lib/supabase/meal-plans";
import {
  swapPlannedMeal as swapPlannedMealImpl,
  undoMealSwap as undoMealSwapImpl,
  type SwapChange,
  type SwapMealResult,
} from "@/lib/supabase/meal-swap";

// Placing, removing and clearing meals is planning, so it needs canPlan.
// Ticking a meal eaten or swapping it on Today stays open once a trial ends,
// so the week already planned can still be finished.
//
// Anything that changes which recipes are planned also brings the week's
// grocery list with it, and returns what happened to the list as `groceryList`.

export async function assignRecipeToSlot(
  meal_plan_id: string,
  recipe_id: string,
  day_of_week: number,
  meal_type: MealType,
  slot_index = 0,
) {
  const blocked = await planningAccessError();
  if (blocked) return { error: blocked };
  const result = await assignRecipeToSlotImpl(meal_plan_id, recipe_id, day_of_week, meal_type, slot_index);
  if (!("success" in result)) return result;
  return { ...result, groceryList: await syncGroceryList(meal_plan_id) };
}

export async function quickAddMeal(
  meal_plan_id: string,
  day_of_week: number,
  meal_type: MealType,
  quick_add_name: string,
  quick_add_calories?: number | null,
  slot_index = 0,
) {
  const blocked = await planningAccessError();
  if (blocked) return { error: blocked };
  const result = await quickAddMealImpl(
    meal_plan_id,
    day_of_week,
    meal_type,
    quick_add_name,
    quick_add_calories,
    slot_index,
  );
  if (!("success" in result)) return result;
  // It can take the place of a recipe.
  return { ...result, groceryList: await syncGroceryList(meal_plan_id) };
}

export async function removeSlotEntry(entry_id: string) {
  const blocked = await planningAccessError();
  if (blocked) return { error: blocked };
  const result = await removeSlotEntryImpl(entry_id);
  if (!("success" in result)) return result;
  return { ...result, groceryList: result.mealPlanId ? await syncGroceryList(result.mealPlanId) : worstSync([]) };
}

export async function clearWeekEntries(meal_plan_id: string) {
  const blocked = await planningAccessError();
  if (blocked) return { error: blocked };
  const result = await clearWeekEntriesImpl(meal_plan_id);
  if (!("success" in result)) return result;
  return { ...result, groceryList: await syncGroceryList(meal_plan_id) };
}

/** Swap a planned meal for another recipe; with dontSuggest, also archive the recipe. */
export async function swapPlannedMeal(
  entry_id: string,
  options: { skipRecipeIds?: string[]; dontSuggest?: boolean } = {},
): Promise<{ error: string } | (Extract<SwapMealResult, { success: true }> & { groceryList: GrocerySync })> {
  const blocked = await planningAccessError();
  if (blocked) return { error: blocked };
  const result = await swapPlannedMealImpl(entry_id, options);
  if ("error" in result) return result;
  return { ...result, groceryList: await syncGroceryLists(result.mealPlanIds) };
}

export async function undoMealSwap(input: {
  changes: SwapChange[];
  archivedRecipeId: string | null;
  createdRecipeIds?: string[];
}) {
  const blocked = await planningAccessError();
  if (blocked) return { error: blocked };
  const result = await undoMealSwapImpl(input);
  if ("error" in result) return result;
  return { ...result, groceryList: await syncGroceryLists(result.mealPlanIds) };
}

export async function setMealEntryStatus(entry_id: string, status: MealEntryStatus) {
  return setMealEntryStatusImpl(entry_id, status);
}

export async function replaceMealEntry(
  entry_id: string,
  replacement: { name: string; calories: number | null },
) {
  return replaceMealEntryImpl(entry_id, replacement);
}
