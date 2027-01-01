"use client";

import { ArrowLeftRight, Flame, Leaf, Loader2, MoreHorizontal, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { removeSlotEntry, swapPlannedMeal, undoMealSwap } from "@/lib/supabase/meal-plan-actions";
import type { SwapMealResult } from "@/lib/supabase/meal-swap";
import { trackMealChanged } from "@/lib/analytics/events";
import { groceryNote, type GrocerySync } from "@/lib/grocery/syncNote";
import { refreshNativeReminders } from "@/lib/native/reminders";
import { useToast } from "@/components/ui/use-toast";
import { MealThumbnail } from "@/components/ui/MealThumbnail";
import { MealActionsSheet } from "@/components/planner/MealActionsSheet";
import { getDietTag } from "@/lib/ui/dietTags";
import { getDietTagStyle } from "@/lib/ui/dietTagStyles";
import { mealTintClasses, QUICK_ADD_VISUAL } from "@/lib/ui/mealVisuals";
import { ds } from "@/lib/ui/classes";
import { recipeDietWarnings, type ProfileDietPrefs } from "@/lib/utils/diet";
import {
 normalizeRecipeNutritionEmbed,
 type RecipeNutritionSummary,
} from "@/lib/utils/recipe-nutrition";
import { getEntryCalories, getEntryName, isSkippedEntry } from "@/types";
import type { MealPlanEntry } from "@/types";

type Props = {
 entry: MealPlanEntry;
 dietPrefs?: ProfileDietPrefs | null;
 dietaryPreferences?: string[];
 /** Compact vertical layout for narrow planner grid cells. */
 variant?:"default" |"grid";
 /** No swap, remove or other actions: a view-only planner (a trial that has ended). */
 readOnly?: boolean;
};

type SwapSuccess = Extract<SwapMealResult, { success: true }> & { groceryList: GrocerySync };

/** What the toast says after a swap, so people know what changed and where. */
export function swapToastText(result: SwapSuccess): { title: string; description?: string } {
 const listNote = groceryNote(result.groceryList);
 const fmt = (n: number) => n.toLocaleString("en-GB");
 const over = result.day ? result.day.calories - result.day.calorieTarget : 0;
 // A half-planned day is always far under, so its total isn't news.
 const dayNote = result.day && over > -0.25 * result.day.calorieTarget
 ? result.day.onTarget
 ? `The day is now ${fmt(result.day.calories)} of ${fmt(result.day.calorieTarget)} kcal, with ${result.day.protein} g protein.`
 : `The day is now ${fmt(result.day.calories)} kcal, ${fmt(Math.abs(over))} ${over > 0 ?"over" :"under"} your target.`
 :"";
 const newNote = result.replacement && result.createdRecipeIds.includes(result.replacement.recipeId)
 ?"New recipe, made to fit and added to your library."
 :"";
 if (result.archivedRecipeId) {
 const others = result.changes.length - 1;
 const what = result.replacement
 ? others > 0
 ? `Swapped for ${result.replacement.name} here and in ${others} other planned ${others === 1 ?"meal" :"meals"}.`
 : `Swapped for ${result.replacement.name}.`
 :"Nothing else fitted, so it's off the plan.";
 return {
 title: `${result.previousName} won't be suggested again`,
 description: [what,"It's in Archived recipes if you change your mind.", listNote].filter(Boolean).join(" "),
 };
 }
 return {
 title: `Swapped for ${result.replacement?.name ??"another meal"}`,
 description: [newNote, dayNote, listNote].filter(Boolean).join(" ") || undefined,
 };
}

export function RecipeSlotCard({
 entry,
 dietPrefs,
 dietaryPreferences = [],
 variant ="default",
 readOnly = false,
}: Props) {
 const router = useRouter();
 const [isPending, startTransition] = useTransition();
 const [removed, setRemoved] = useState(false);
 const [sheetOpen, setSheetOpen] = useState(false);
 const [swapping, setSwapping] = useState(false);
 // Recipes this card has already shown, so pressing Swap again moves on
 // rather than bouncing between two. The card keeps its key (the entry id)
 // across a swap, so this survives the refresh.
 const seenRef = useRef<Set<string>>(new Set());
 const { toast } = useToast();
 if (removed) return null;

 const name = getEntryName(entry);
 const recipeIdForLink = entry.recipe_id ?? entry.recipe?.id ?? null;
 const isQuickAdd = !recipeIdForLink;
 const recipe = entry.recipe;
 const nutrition = normalizeRecipeNutritionEmbed(
 recipe?.recipe_nutrition as RecipeNutritionSummary | RecipeNutritionSummary[] | null | undefined,
 );
 const calories = getEntryCalories(entry);
 // Recorded as not eaten on Today. Stays in the grid as the record of the
 // plan, dimmed so it reads as history, and the totals row already omits it.
 const skipped = isSkippedEntry(entry);
 // Eaten and skipped meals are history; only meals still ahead can be swapped.
 const canSwap = !readOnly && !isQuickAdd && !skipped && !entry.eaten_at;
 const busy = isPending || swapping;
 const protein = nutrition?.protein_g ?? null;
 const carbs = nutrition?.carbs_g ?? 0;
 const fat = nutrition?.fat_g ?? 0;

 const dietTag =
 !isQuickAdd && calories != null
 ? getDietTag(calories, protein ?? 0, carbs, fat, dietaryPreferences)
 : null;

 const dietWarnings =
 dietPrefs && recipe
 ? recipeDietWarnings(dietPrefs, {
 fits_vegetarian: recipe.fits_vegetarian ?? null,
 fits_vegan: recipe.fits_vegan ?? null,
 fits_gluten_free: recipe.fits_gluten_free ?? null,
 })
 : [];

 function handleRemove() {
 setSheetOpen(false);
 setRemoved(true);
 startTransition(async () => {
 try {
 const result = await removeSlotEntry(entry.id);
 if (result?.error) {
 setRemoved(false);
 console.error("[handleRemove] failed", {
 entryId: entry.id,
 day: entry.day_of_week,
 mealType: entry.meal_type,
 error: result.error,
 });
 toast({
 title:"Failed to remove",
 description: result.error,
 variant:"destructive",
 });
 return;
 }
 trackMealChanged("remove");
 refreshNativeReminders();
 router.refresh();
 if ("groceryList" in result && result.groceryList === "failed") {
 toast({ title:"Meal removed", description: groceryNote(result.groceryList) });
 }
 } catch (err) {
 setRemoved(false);
 const message = err instanceof Error ? err.message :"Could not remove meal";
 console.error("[handleRemove] failed", {
 entryId: entry.id,
 day: entry.day_of_week,
 mealType: entry.meal_type,
 error: message,
 stack: err instanceof Error ? err.stack : undefined,
 });
 toast({
 title:"Failed to remove",
 description: message,
 variant:"destructive",
 });
 }
 });
 }

 // Not tied to this card: after "Don't suggest this again" the card may be
 // gone (nothing fitted, so the meal came off the plan) when Undo is pressed.
 async function handleUndo(result: SwapSuccess) {
 try {
 const res = await undoMealSwap({
 changes: result.changes,
 archivedRecipeId: result.archivedRecipeId,
 createdRecipeIds: result.createdRecipeIds,
 });
 if ("error" in res) {
 toast({ title:"Couldn't undo", description: res.error, variant:"destructive" });
 return;
 }
 trackMealChanged("undo");
 refreshNativeReminders();
 router.refresh();
 if (res.groceryList === "failed") {
 toast({ title:"Swap undone", description: groceryNote(res.groceryList) });
 }
 } catch (err) {
 toast({
 title:"Couldn't undo",
 description: err instanceof Error ? err.message :"Please try again.",
 variant:"destructive",
 });
 }
 }

 function handleSwap(dontSuggest: boolean) {
 setSheetOpen(false);
 if (entry.recipe_id) seenRef.current.add(entry.recipe_id);
 setSwapping(true);
 startTransition(async () => {
 try {
 const result = await swapPlannedMeal(entry.id, {
 skipRecipeIds: [...seenRef.current],
 dontSuggest,
 });
 if ("error" in result) {
 toast({
 title: dontSuggest ?"Couldn't stop suggesting it" :"Couldn't swap this meal",
 description: result.error,
 variant:"destructive",
 });
 return;
 }
 trackMealChanged(dontSuggest ?"dont_suggest" :"swap");
 if (result.replacement) seenRef.current.add(result.replacement.recipeId);
 refreshNativeReminders();
 router.refresh();
 toast({
 ...swapToastText(result),
 key: `swap-${entry.id}`,
 durationMs: 10000,
 action: { label:"Undo", onClick: () => void handleUndo(result) },
 });
 } catch (err) {
 console.error("[handleSwap] failed", {
 entryId: entry.id,
 dontSuggest,
 error: err instanceof Error ? err.message : String(err),
 });
 toast({
 title: dontSuggest ?"Couldn't stop suggesting it" :"Couldn't swap this meal",
 description:"Please try again.",
 variant:"destructive",
 });
 } finally {
 setSwapping(false);
 }
 });
 }

 const macroLine =
 calories != null ? (
 <div className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 ${variant ==="grid" ?"mt-1" :"mt-1.5 gap-3"}`}>
 <span className="flex items-baseline gap-1">
 <Flame className="h-3 w-3 shrink-0 text-[var(--brand-action)]" aria-hidden />
 <span className={ds.statValueSm}>{Math.round(calories)}</span>
 <span className={ds.tierMeta}>kcal</span>
 </span>
 {protein != null ? (
 <span className="flex items-baseline gap-1">
 <Leaf className="h-3 w-3 shrink-0 text-[var(--brand-action)]" aria-hidden />
 <span className={ds.statValueSm}>{Math.round(protein)}g</span>
 <span className={ds.tierMeta}>P</span>
 </span>
 ) : null}
 </div>
 ) : isQuickAdd ? (
 <p className={`mt-1 ${ds.tierMeta}`}>Quick add</p>
 ) : null;

 const cardInner =
 variant ==="grid" ? (
 <div
 className={`card-soft flex min-h-[88px] min-w-0 w-full flex-col rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] p-2 ${readOnly ?"" :"pr-7"} ${
 busy ?"opacity-50" :""
 }`}
 >
 {dietTag ? (
 <span
 className={`mb-1 inline-flex w-fit max-w-full shrink-0 rounded-full px-2 py-0.5 text-2xs font-medium leading-tight ${getDietTagStyle(dietTag)}`}
 >
 {dietTag}
 </span>
 ) : null}
 <p
 className={`min-w-0 w-full break-words line-clamp-2 text-xs font-semibold leading-snug ${ds.tierPrimary} ${
 skipped ?"line-through" :""
 }`}
 title={skipped ? `${name} — skipped` : name}
 >
 {name}
 </p>
 {skipped ? <p className={`${ds.tierMeta} text-2xs`}>Skipped</p> : null}
 {macroLine}
 {dietWarnings.length > 0 ? (
 <p
 className="mt-1 line-clamp-1 text-2xs font-medium text-[var(--semantic-warn-text)]"
 title={dietWarnings.join(" ·")}
 >
 {dietWarnings.join(" ·")}
 </p>
 ) : null}
 </div>
 ) : (
 <div
 className={`card-soft flex items-start gap-3 rounded-[14px] border border-[var(--border-default)] bg-[var(--surface-card)] p-3.5 transition-colors hover:border-[var(--brand-primary)] ${
 readOnly ?"" :"pr-12"
 } ${busy ?"opacity-50" :""}`}
 >
 {isQuickAdd ? (
 <div
 className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${mealTintClasses(QUICK_ADD_VISUAL.mealType)}`}
 >
 <Sparkles className="h-5 w-5" aria-hidden strokeWidth={2} />
 </div>
 ) : (
 <MealThumbnail recipeName={name} mealType={entry.meal_type} size="sm" />
 )}

 <div className="min-w-0 flex-1">
 {dietTag ? (
 <span
 className={`mb-1 inline-flex w-fit max-w-full rounded-full px-2 py-0.5 text-xs font-medium ${getDietTagStyle(dietTag)}`}
 >
 {dietTag}
 </span>
 ) : null}
 <p
 className={`min-w-0 break-words line-clamp-2 text-sm font-semibold leading-snug ${ds.tierPrimary}`}
 title={name}
 >
 {name}
 </p>
 {macroLine}
 {dietWarnings.length > 0 ? (
 <p
 className="mt-1 line-clamp-1 text-2xs font-medium text-[var(--semantic-warn-text)]"
 title={dietWarnings.join(" ·")}
 >
 {dietWarnings.join(" ·")}
 </p>
 ) : null}
 </div>

 {/* The action buttons sit in this space when the card can be edited. */}
 {!isQuickAdd && readOnly ? (
 <svg
 className="h-4 w-4 flex-shrink-0 self-center text-[var(--text-muted)]"
 fill="none"
 viewBox="0 0 24 24"
 stroke="currentColor"
 aria-hidden
 >
 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
 </svg>
 ) : null}
 </div>
 );

 const grid = variant ==="grid";
 const actionBtn = `flex items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-action)] disabled:opacity-50 ${
 grid ?"h-6 w-6" :"h-9 w-9"
 }`;

 return (
 <div className={`group relative min-w-0 ${skipped ?"opacity-50" :""}`}>
 {recipeIdForLink && !isQuickAdd ? (
 <Link
 href={`/recipes/${encodeURIComponent(String(recipeIdForLink))}`}
 className="block min-w-0 outline-none ring-offset-2 focus-visible:ring-2 focus-visible:ring-[var(--brand-action)]"
 aria-label={`Open recipe ${name}`}
 >
 {cardInner}
 </Link>
 ) : (
 cardInner
 )}
 {readOnly ? null : (
 <div
 className={`absolute z-10 flex flex-col ${
 grid ?"right-0.5 top-0.5 gap-0.5" :"right-1.5 top-1/2 -translate-y-1/2 gap-0.5"
 }`}
 >
 {canSwap ? (
 <button
 type="button"
 onClick={() => handleSwap(false)}
 disabled={busy}
 aria-label={`Swap ${name} for another meal`}
 title="Swap for another meal"
 className={actionBtn}
 >
 {swapping ? (
 <Loader2 className={`${grid ?"h-3.5 w-3.5" :"h-4 w-4"} animate-spin motion-reduce:animate-none`} aria-hidden />
 ) : (
 <ArrowLeftRight className={grid ?"h-3.5 w-3.5" :"h-4 w-4"} aria-hidden />
 )}
 </button>
 ) : null}
 <button
 type="button"
 onClick={() => setSheetOpen(true)}
 disabled={busy}
 aria-label={`More options for ${name}`}
 aria-haspopup="dialog"
 title="More"
 className={actionBtn}
 >
 <MoreHorizontal className={grid ?"h-3.5 w-3.5" :"h-4 w-4"} aria-hidden />
 </button>
 </div>
 )}
 {sheetOpen ? (
 <MealActionsSheet
 mealName={name}
 canDontSuggest={canSwap}
 onDontSuggest={() => handleSwap(true)}
 onRemove={handleRemove}
 onClose={() => setSheetOpen(false)}
 />
 ) : null}
 </div>
 );
}
