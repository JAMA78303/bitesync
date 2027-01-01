"use server";

import type { MealType } from "@/types";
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

export async function assignRecipeToSlot(
  meal_plan_id: string,
  recipe_id: string,
  day_of_week: number,
  meal_type: MealType,
  slot_index = 0,
) {
  const blocked = await planningAccessError();
  if (blocked) return { error: blocked };
  return assignRecipeToSlotImpl(meal_plan_id, recipe_id, day_of_week, meal_type, slot_index);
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
  return quickAddMealImpl(
    meal_plan_id,
    day_of_week,
    meal_type,
    quick_add_name,
    quick_add_calories,
    slot_index,
  );
}

export async function removeSlotEntry(entry_id: string) {
  const blocked = await planningAccessError();
  if (blocked) return { error: blocked };
  return removeSlotEntryImpl(entry_id);
}

export async function clearWeekEntries(meal_plan_id: string) {
  const blocked = await planningAccessError();
  if (blocked) return { error: blocked };
  return clearWeekEntriesImpl(meal_plan_id);
}

/** Swap a planned meal for another recipe; with dontSuggest, also archive the recipe. */
export async function swapPlannedMeal(
  entry_id: string,
  options: { skipRecipeIds?: string[]; dontSuggest?: boolean } = {},
): Promise<SwapMealResult> {
  const blocked = await planningAccessError();
  if (blocked) return { error: blocked };
  return swapPlannedMealImpl(entry_id, options);
}

export async function undoMealSwap(input: {
  changes: SwapChange[];
  archivedRecipeId: string | null;
  createdRecipeIds?: string[];
}) {
  const blocked = await planningAccessError();
  if (blocked) return { error: blocked };
  return undoMealSwapImpl(input);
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
