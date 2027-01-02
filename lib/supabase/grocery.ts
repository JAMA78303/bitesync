/** Query helpers and mutation implementations. Not a Server Action module — clients must import from grocery-actions.ts. */
import { toUserFacingError } from "@/lib/errors/userFacing";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { applyPantryToShoppingList } from "@/lib/grocery/applyPantryToShoppingList";
import { groceryListState, saveGroceryChanges, untilCurrent, type GroceryScope } from "@/lib/grocery/saveList";
import { groceryListChanges, type GroceryListChanges, type GroceryRow } from "@/lib/grocery/syncList";
import { worstSync, type GrocerySync } from "@/lib/grocery/syncNote";
import { groceryWeeks } from "@/lib/grocery/whichWeek";
import { addDays, getMonday, toLocalISO } from "@/lib/utils/dates";
import { getPantryItems, pantryRowToAvailable } from "@/lib/supabase/pantry";
import {
  mealPlanRecipeServings,
  mergeScaledRecipeIngredients,
  normalizeIngredientsForShopping,
} from "@/lib/utils/merge";
import type { MealType } from "@/types";

type GroceryReplaceItem = {
  name: string;
  quantity: number;
  unit: string;
};

function isMissingArchivedAtColumn(message?: string | null): boolean {
  if (!message) return false;
  return message.toLowerCase().includes("archived_at");
}

function schemaMissingColumn(message: string | null | undefined, column: string): boolean {
  if (!message) return false;
  const m = message.toLowerCase();
  const c = column.toLowerCase();
  if (!m.includes(c)) return false;
  return (
    m.includes("does not exist") ||
    m.includes("unknown column") ||
    m.includes("undefined column") ||
    m.includes("could not find") /* PostgREST */
  );
}

function normalizeGroceryScopeDaysForStorage(selectedDays?: number[]): number[] | null {
  if (!selectedDays?.length) return null;
  const sorted = [...new Set(selectedDays)].sort((a, b) => a - b);
  if (sorted.length >= 7) return null;
  return sorted;
}

async function persistGroceryScopeDays(
  supabase: Awaited<ReturnType<typeof createClient>>,
  meal_plan_id: string,
  selectedDays?: number[],
): Promise<void> {
  const scope = normalizeGroceryScopeDaysForStorage(selectedDays);
  const { error } = await supabase
    .from("meal_plans")
    .update({ grocery_scope_days: scope })
    .eq("id", meal_plan_id);
  if (error && schemaMissingColumn(error.message, "grocery_scope_days")) return;
}

async function restoreManualGrocerySnapshot(
  supabase: Awaited<ReturnType<typeof createClient>>,
  meal_plan_id: string,
  manualRows: { name: string; quantity: number; unit: string; is_checked: boolean | null }[] | null | undefined,
  archivedRecipeDerivedOnly: boolean,
): Promise<{ error: string | null }> {
  if (archivedRecipeDerivedOnly || !manualRows?.length) return { error: null };

  const payload = manualRows.map((row) => ({
    meal_plan_id,
    name: row.name,
    quantity: row.quantity,
    unit: row.unit,
    is_checked: row.is_checked ?? false,
    archived_at: null as string | null,
    is_manual: true,
  }));

  const { error } = await supabase.from("grocery_items").insert(payload);
  if (!error) return { error: null };

  if (error.message.toLowerCase().includes("is_manual")) {
    const legacyPayload = payload.map((item) => {
      const { is_manual: omitted, ...rest } = item;
      void omitted;
      return rest;
    });
    const { error: legacyError } = await supabase.from("grocery_items").insert(legacyPayload);
    return { error: legacyError?.message ?? null };
  }

  return { error: toUserFacingError(error, "grocery", "groceryDb") };
}

export async function replaceGroceryItemsWithMerged(
  meal_plan_id: string,
  merged: GroceryReplaceItem[],
  selectedDays?: number[],
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized" };

  const { error } = await supabase.rpc("replace_grocery_items", {
    p_meal_plan_id: meal_plan_id,
    p_items: merged,
  });

  const finishGenerate = async () => {
    await persistGroceryScopeDays(supabase, meal_plan_id, selectedDays);
    revalidatePath("/grocery");
  };

  if (error) {
    const shouldFallback =
      error.message.toLowerCase().includes("replace_grocery_items") ||
      isMissingArchivedAtColumn(error.message) ||
      schemaMissingColumn(error.message, "is_manual");

    if (!shouldFallback) return { error: toUserFacingError(error, "grocery", "groceryDb") };

    const now = new Date().toISOString();

    const { data: manualRowsToRestore } = await supabase
      .from("grocery_items")
      .select("name, quantity, unit, is_checked")
      .eq("meal_plan_id", meal_plan_id)
      .eq("is_manual", true)
      .is("archived_at", null);

    const msgIsManualMissing = (message: string) => message.toLowerCase().includes("is_manual");

    let archivedRecipeDerivedOnly = false;
    const { error: softManualFiltered } = await supabase
      .from("grocery_items")
      .update({ archived_at: now })
      .eq("meal_plan_id", meal_plan_id)
      .eq("is_manual", false);

    if (!softManualFiltered) {
      archivedRecipeDerivedOnly = true;
    } else if (!msgIsManualMissing(softManualFiltered.message)) {
      if (!isMissingArchivedAtColumn(softManualFiltered.message)) return { error: softManualFiltered.message };

      const { error: hardDeleteError } = await supabase.from("grocery_items").delete().eq("meal_plan_id", meal_plan_id);
      if (hardDeleteError) return { error: hardDeleteError.message };
      archivedRecipeDerivedOnly = false;
    } else {
      const { error: legacySoft } = await supabase
        .from("grocery_items")
        .update({ archived_at: now })
        .eq("meal_plan_id", meal_plan_id);
      if (legacySoft && !isMissingArchivedAtColumn(legacySoft.message)) return { error: legacySoft.message };
      if (legacySoft && isMissingArchivedAtColumn(legacySoft.message)) {
        const { error: hardDeleteError } = await supabase.from("grocery_items").delete().eq("meal_plan_id", meal_plan_id);
        if (hardDeleteError) return { error: hardDeleteError.message };
      }
      archivedRecipeDerivedOnly = false;
    }

    const rows = merged.map((item) => ({
      meal_plan_id,
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
      is_checked: false,
      archived_at: null as string | null,
      is_manual: false,
    }));

    const { error: insertError } = await supabase.from("grocery_items").insert(rows);
    if (!insertError) {
      const restore = await restoreManualGrocerySnapshot(supabase, meal_plan_id, manualRowsToRestore, archivedRecipeDerivedOnly);
      if (restore.error) return { error: restore.error };
      await finishGenerate();
      return { success: true as const };
    }

    // Legacy fallback if archived_at / is_manual columns do not exist yet.
    const legacyRows = merged.map((item) => ({
      meal_plan_id,
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
      is_checked: false,
    }));

    const { error: legacyInsertError } = await supabase.from("grocery_items").insert(legacyRows);
    if (legacyInsertError) return { error: legacyInsertError.message };

    const restoreLegacy = await restoreManualGrocerySnapshot(supabase, meal_plan_id, manualRowsToRestore, archivedRecipeDerivedOnly);
    if (restoreLegacy.error) return { error: restoreLegacy.error };
  }

  await finishGenerate();
  return { success: true as const };
}

export async function getGroceryItems(meal_plan_id: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("grocery_items")
    .select("id, name, quantity, unit, is_checked, is_manual, created_at")
    .eq("meal_plan_id", meal_plan_id)
    .is("archived_at", null)
    .order("is_checked", { ascending: true })
    .order("name", { ascending: true });

  if (!error) return { data, error };

  if (isMissingArchivedAtColumn(error.message)) {
    const { data: fallbackData, error: fallbackError } = await supabase
      .from("grocery_items")
      .select("id, name, quantity, unit, is_checked, created_at")
      .eq("meal_plan_id", meal_plan_id)
      .order("is_checked", { ascending: true })
      .order("name", { ascending: true });
    return { data: fallbackData, error: fallbackError };
  }

  if (schemaMissingColumn(error.message, "is_manual")) {
    const { data: fallbackData, error: fallbackError } = await supabase
      .from("grocery_items")
      .select("id, name, quantity, unit, is_checked, created_at")
      .eq("meal_plan_id", meal_plan_id)
      .is("archived_at", null)
      .order("is_checked", { ascending: true })
      .order("name", { ascending: true });
    return { data: fallbackData, error: fallbackError };
  }

  return { data: null, error };
}

export async function toggleGroceryItem(item_id: string, is_checked: boolean) {
  const supabase = await createClient();
  const { error } = await supabase.from("grocery_items").update({ is_checked }).eq("id", item_id);
  if (error) return { error: toUserFacingError(error, "grocery", "groceryDb") };
  // No revalidatePath: the page shows ticks itself (GroceryTicksProvider), and
  // re-rendering it into every tick's reply could break the page on a weak signal.
  return { success: true };
}

export async function deleteGroceryItem(item_id: string) {
  const supabase = await createClient();
  const now = new Date().toISOString();
  // Marked as their choice, so the next change to the plan doesn't put it back.
  let { error } = await supabase
    .from("grocery_items")
    .update({ archived_at: now, removed_by_user: true })
    .eq("id", item_id);
  if (error && schemaMissingColumn(error.message, "removed_by_user")) {
    ({ error } = await supabase.from("grocery_items").update({ archived_at: now }).eq("id", item_id));
  }

  if (error && error.message.toLowerCase().includes("archived_at")) {
    const { error: fallbackError } = await supabase.from("grocery_items").delete().eq("id", item_id);
    if (fallbackError) return { error: fallbackError.message };
  } else if (error) {
    return { error: toUserFacingError(error, "grocery", "groceryDb") };
  }

  revalidatePath("/grocery");
  return { success: true };
}

export async function getMealPlanIdForWeek(weekStartDate?: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const week = weekStartDate ?? toLocalISO(getMonday(new Date()));
  const { data } = await supabase
    .from("meal_plans")
    .select("id")
    .eq("user_id", user.id)
    .eq("week_start_date", week)
    .order("created_at", { ascending: false })
    .limit(1);
  return data?.[0]?.id ?? null;
}

type Client = Awaited<ReturnType<typeof createClient>>;

type PlanShopping =
  | { lines: GroceryReplaceItem[]; omittedCount: number; reducedCount: number; mealTypes: MealType[] }
  | { empty: "no-meals" | "no-ingredients" }
  | { error: string };

/** What a plan's meals need, in shopping amounts and after the pantry. */
async function planShoppingLines(
  supabase: Client,
  meal_plan_id: string,
  days?: number[] | null,
  mealTypes?: MealType[] | null,
): Promise<PlanShopping> {
  const { data, error } = await supabase
    .from("meal_plan_entries")
    .select("recipe_id, day_of_week, meal_type")
    .eq("meal_plan_id", meal_plan_id)
    .not("recipe_id", "is", null);
  if (error) return { error: toUserFacingError(error, "grocery", "groceryDb") };

  const planned = (data ?? []) as { recipe_id: string; day_of_week: number; meal_type: MealType }[];
  const entries = planned.filter(
    (e) => (!days?.length || days.includes(e.day_of_week)) && (!mealTypes?.length || mealTypes.includes(e.meal_type)),
  );
  if (!entries.length) return { empty: "no-meals" };

  const servingsByRecipe = mealPlanRecipeServings(entries);
  const { data: ingredients, error: ingredientsError } = await supabase
    .from("recipe_ingredients")
    .select("recipe_id, name, quantity, unit")
    .in("recipe_id", Array.from(servingsByRecipe.keys()));
  if (ingredientsError) return { error: toUserFacingError(ingredientsError, "grocery", "groceryDb") };
  if (!ingredients?.length) return { empty: "no-ingredients" };

  const merged = normalizeIngredientsForShopping(
    mergeScaledRecipeIngredients(
      ingredients as { recipe_id: string; name: string; quantity: number; unit: string }[],
      servingsByRecipe,
    ),
  );
  const { items, omittedCount, reducedCount } = applyPantryToShoppingList(
    merged,
    (await getPantryItems()).map(pantryRowToAvailable),
  );
  return { lines: items, omittedCount, reducedCount, mealTypes: [...new Set(planned.map((e) => e.meal_type))] };
}

/**
 * Change a list in place, for a database without the functions in
 * sql/2027-01-02_grocery_list_lock.sql. New rows go on before old ones come
 * off: if the connection drops in between, the list has something twice rather
 * than something missing, and the next change tidies it.
 */
async function saveWithoutLock(
  supabase: Client,
  meal_plan_id: string,
  changes: GroceryListChanges,
): Promise<{ error: string } | { success: true }> {
  if (changes.add.length) {
    const { error } = await supabase.from("grocery_items").insert(
      changes.add.map((item) => ({
        meal_plan_id,
        name: item.name,
        quantity: item.quantity,
        unit: item.unit,
        is_checked: false,
        is_manual: false,
      })),
    );
    if (error) return { error: toUserFacingError(error, "grocery", "groceryDb") };
  }
  if (changes.remove.length) {
    const now = new Date().toISOString();
    let { error } = await supabase
      .from("grocery_items")
      .update({ archived_at: now, removed_by_user: false })
      .in("id", changes.remove);
    if (error && schemaMissingColumn(error.message, "removed_by_user")) {
      ({ error } = await supabase.from("grocery_items").update({ archived_at: now }).in("id", changes.remove));
    }
    if (error) return { error: toUserFacingError(error, "grocery", "groceryDb") };
  }
  return { success: true };
}

const GROCERY_ROW = "id, name, quantity, unit, is_checked, is_manual";

export async function generateGroceryList(meal_plan_id: string, selectedDays?: number[], selectedMealTypes?: MealType[]) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized" };

  const attempt = async () => {
    const state = await groceryListState(supabase, meal_plan_id);
    const shopping = await planShoppingLines(supabase, meal_plan_id, selectedDays, selectedMealTypes);
    if ("error" in shopping) return { error: shopping.error };
    if ("empty" in shopping) {
      return {
        error:
          shopping.empty === "no-meals" ? "No meals with recipes in selected days." : "Your recipes have no ingredients.",
      };
    }

    // Which meals it's for, so later changes to the plan keep to them. All of
    // the plan's meal types means "everything", including ones added later.
    const everyMeal = !selectedMealTypes?.length || shopping.mealTypes.every((type) => selectedMealTypes.includes(type));
    const scope: GroceryScope = {
      days: normalizeGroceryScopeDaysForStorage(selectedDays),
      meals: everyMeal ? null : (selectedMealTypes ?? null),
    };

    const { data: current } = await supabase
      .from("grocery_items")
      .select(GROCERY_ROW)
      .eq("meal_plan_id", meal_plan_id)
      .is("archived_at", null);
    // Anything ticked stays ticked when they change which days it's for.
    // Items they'd taken off aren't passed: asking for a list is a fresh start.
    const changes = groceryListChanges(shopping.lines, (current ?? []) as GroceryRow[]);

    if (state !== null) {
      if (!(await saveGroceryChanges(supabase, meal_plan_id, state, changes, scope))) return "stale" as const;
    } else {
      const saved = await makeListWithoutLock(supabase, meal_plan_id, shopping.lines, (current ?? []) as GroceryRow[], changes, scope);
      if ("error" in saved) return { error: saved.error };
    }
    revalidatePath("/grocery");
    return { success: true as const, pantryOmitted: shopping.omittedCount, pantryReduced: shopping.reducedCount };
  };

  try {
    return await untilCurrent(attempt);
  } catch (err) {
    return { error: toUserFacingError(err, "grocery", "groceryDb") };
  }
}

/** Making a list on a database without sql/2027-01-02_grocery_list_lock.sql. */
async function makeListWithoutLock(
  supabase: Client,
  meal_plan_id: string,
  lines: GroceryReplaceItem[],
  rows: GroceryRow[],
  changes: GroceryListChanges,
  scope: GroceryScope,
): Promise<{ error: string } | { success: true }> {
  await supabase
    .from("grocery_items")
    .update({ removed_by_user: null })
    .eq("meal_plan_id", meal_plan_id)
    .eq("removed_by_user", true);

  if (rows.some((row) => row.is_checked && !row.is_manual)) {
    const saved = await saveWithoutLock(supabase, meal_plan_id, changes);
    if ("error" in saved) return saved;
    await persistGroceryScopeDays(supabase, meal_plan_id, scope.days ?? undefined);
  } else {
    const result = await replaceGroceryItemsWithMerged(meal_plan_id, lines, scope.days ?? undefined);
    if (!("success" in result)) return { error: result.error };
  }

  const { error } = await supabase.from("meal_plans").update({ grocery_scope_meals: scope.meals }).eq("id", meal_plan_id);
  if (error && !schemaMissingColumn(error.message, "grocery_scope_meals")) {
    console.warn("[grocery] meal types not saved:", error.message);
  }
  return { success: true };
}

/**
 * Bring a week's grocery list back in step after its plan changed.
 *
 * Every change to a plan calls this: until Jan 2027 none of them did, and only
 * Swap said the list was out of date. Keeps to the days and meal types the
 * list was made for. Never makes a list for a week that has none, or one the
 * person deleted. Never throws: the meal has already changed by now, and a
 * list that can't be reached mustn't make that look like a failure.
 */
export async function syncGroceryList(meal_plan_id: string): Promise<GrocerySync> {
  try {
    const supabase = await createClient();
    const result = await untilCurrent(() => syncOnce(supabase, meal_plan_id));
    if (result === "updated") revalidatePath("/grocery");
    return result;
  } catch (err) {
    console.error("[syncGroceryList] failed", { mealPlanId: meal_plan_id, error: err instanceof Error ? err.message : String(err) });
    return "failed";
  }
}

/** One go at it. "stale": the plan or the list changed while this was working it out, so nothing was saved. */
async function syncOnce(supabase: Client, meal_plan_id: string): Promise<GrocerySync | "stale"> {
  // First, so that any change after this line is noticed when saving.
  const state = await groceryListState(supabase, meal_plan_id);

  const active = await supabase
    .from("grocery_items")
    .select(GROCERY_ROW)
    .eq("meal_plan_id", meal_plan_id)
    .is("archived_at", null);
  if (active.error) throw new Error(active.error.message);
  const rows = (active.data ?? []) as GroceryRow[];

  // Rows that came off the list: by the person, or by an earlier sync. An
  // error means the columns aren't there yet (sql/2027-01-01_grocery_sync.sql).
  const off = await supabase
    .from("grocery_items")
    .select("name, quantity, unit, removed_by_user")
    .eq("meal_plan_id", meal_plan_id)
    .eq("is_manual", false)
    .not("archived_at", "is", null)
    .not("removed_by_user", "is", null);
  const offRows = off.error ? [] : (off.data ?? []);

  // A cleared week empties its list, but it's still a list: it fills again
  // as meals are added back.
  const hasList = rows.some((row) => !row.is_manual) || offRows.some((row) => row.removed_by_user === false);
  if (!hasList) return "none";

  const scopes = await supabase.from("meal_plans").select("*").eq("id", meal_plan_id).maybeSingle();
  if (scopes.error) throw new Error(scopes.error.message);
  const plan = scopes.data as { grocery_scope_days?: number[] | null; grocery_scope_meals?: MealType[] | null } | null;

  const shopping = await planShoppingLines(supabase, meal_plan_id, plan?.grocery_scope_days, plan?.grocery_scope_meals);
  if ("error" in shopping) throw new Error(shopping.error);

  const changes = groceryListChanges(
    "lines" in shopping ? shopping.lines : [],
    rows,
    offRows.filter((row) => row.removed_by_user) as Pick<GroceryRow, "name" | "quantity" | "unit">[],
  );
  if (!changes.add.length && !changes.remove.length) return "unchanged";

  if (state !== null) return (await saveGroceryChanges(supabase, meal_plan_id, state, changes)) ? "updated" : "stale";
  const saved = await saveWithoutLock(supabase, meal_plan_id, changes);
  if ("error" in saved) throw new Error(saved.error);
  return "updated";
}

/** The same for several weeks at once: "Don't suggest this again" can change more than one. */
export async function syncGroceryLists(meal_plan_ids: string[]): Promise<GrocerySync> {
  return worstSync(await Promise.all([...new Set(meal_plan_ids)].map(syncGroceryList)));
}

/**
 * This week's and later plans, or only those using one of `recipeIds`. For
 * editing or deleting a recipe: ask before deleting, as its meals go with it.
 * From yesterday's week, as it may still be Sunday where the user is.
 */
export async function plansAhead(recipeIds?: string[]): Promise<string[]> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || recipeIds?.length === 0) return [];
  const { data: plans } = await supabase
    .from("meal_plans")
    .select("id")
    .eq("user_id", user.id)
    .gte("week_start_date", toLocalISO(getMonday(addDays(new Date(), -1))));
  const ids = (plans ?? []).map((plan) => String(plan.id));
  if (!recipeIds || !ids.length) return ids;
  const { data: entries } = await supabase
    .from("meal_plan_entries")
    .select("meal_plan_id")
    .in("meal_plan_id", ids)
    .in("recipe_id", recipeIds);
  return [...new Set((entries ?? []).map((entry) => String(entry.meal_plan_id)))];
}

export type GroceryWeek = { weekStart: string; mealPlanId: string | null; hasList: boolean };

/** This week's and next week's plans, and whether each has anything on its list. */
export async function getGroceryWeeks(now: Date = new Date()): Promise<{ thisWeek: GroceryWeek; nextWeek: GroceryWeek }> {
  const { thisWeek, nextWeek } = groceryWeeks(now);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: plans } = user
    ? await supabase
        .from("meal_plans")
        .select("id, week_start_date")
        .eq("user_id", user.id)
        .in("week_start_date", [thisWeek, nextWeek])
    : { data: null };
  const week = async (weekStart: string): Promise<GroceryWeek> => {
    const mealPlanId = (plans?.find((plan) => plan.week_start_date === weekStart)?.id as string | undefined) ?? null;
    return { weekStart, mealPlanId, hasList: mealPlanId ? await groceryListExists(supabase, mealPlanId) : false };
  };
  const [current, next] = await Promise.all([week(thisWeek), week(nextWeek)]);
  return { thisWeek: current, nextWeek: next };
}

async function groceryListExists(supabase: Client, meal_plan_id: string): Promise<boolean> {
  const { count } = await supabase
    .from("grocery_items")
    .select("id", { count: "exact", head: true })
    .eq("meal_plan_id", meal_plan_id)
    .is("archived_at", null);
  return (count ?? 0) > 0;
}

export async function addManualGroceryItem(meal_plan_id: string, name: string, quantity: number, unit: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized" };

  const { data: plan } = await supabase
    .from("meal_plans")
    .select("id")
    .eq("id", meal_plan_id)
    .eq("user_id", user.id)
    .single();

  if (!plan) return { error: "Not found" };

  const payload = {
    meal_plan_id,
    name: name.trim(),
    quantity,
    unit,
    is_checked: false,
    archived_at: null as string | null,
  };

  const { error } = await supabase.from("grocery_items").insert({ ...payload, is_manual: true });

  if (error && error.message.toLowerCase().includes("is_manual")) {
    const { error: fallbackError } = await supabase.from("grocery_items").insert(payload);
    if (fallbackError) return { error: fallbackError.message };
  } else if (error) {
    return { error: toUserFacingError(error, "grocery", "groceryDb") };
  }

  revalidatePath("/grocery");
  return { success: true };
}

export async function deleteGroceryList(meal_plan_id: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized" };

  const { data: plan } = await supabase
    .from("meal_plans")
    .select("id")
    .eq("id", meal_plan_id)
    .eq("user_id", user.id)
    .single();

  if (!plan) return { error: "Not found" };

  const now = new Date().toISOString();
  // Every row is marked as removed, so changing the plan doesn't bring back a list they deleted.
  let { error } = await supabase
    .from("grocery_items")
    .update({ archived_at: now, removed_by_user: true })
    .eq("meal_plan_id", meal_plan_id);
  if (error && schemaMissingColumn(error.message, "removed_by_user")) {
    ({ error } = await supabase.from("grocery_items").update({ archived_at: now }).eq("meal_plan_id", meal_plan_id));
  }

  if (error && error.message.toLowerCase().includes("archived_at")) {
    const { error: fallbackError } = await supabase.from("grocery_items").delete().eq("meal_plan_id", meal_plan_id);
    if (fallbackError) return { error: fallbackError.message };
  } else if (error) {
    return { error: toUserFacingError(error, "grocery", "groceryDb") };
  }

  await supabase.from("meal_plans").update({ grocery_scope_days: null }).eq("id", meal_plan_id);

  revalidatePath("/grocery");
  return { success: true };
}
