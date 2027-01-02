import { createClient } from "@/lib/supabase/server";
import { formatWeekLabel, plannerWeekStart, toLocalISO, weekRelation } from "@/lib/utils/dates";
import { formatGrocerySubtitle } from "@/lib/utils/grocery-display";
import { getGroceryItems, getGroceryWeeks, getMealPlanIdForWeek } from "@/lib/supabase/grocery";
import { groceryWeekToOpen } from "@/lib/grocery/whichWeek";
import { TrackView } from "@/components/analytics/TrackView";
import { GroceryHeader } from "@/components/grocery/GroceryHeader";
import { GroceryWeekSwitch } from "@/components/grocery/GroceryWeekSwitch";
import { GroceryChecklist, GroceryDoneBanner } from "@/components/grocery/GroceryChecklist";
import { GroceryTicksProvider } from "@/components/grocery/GroceryTicks";
import { GroceryEmptyState } from "@/components/grocery/GroceryEmptyState";
import { ManualGroceryAdd } from "@/components/grocery/ManualGroceryAdd";
import { GroceryListActions } from "@/components/grocery/GroceryListActions";
import { MEAL_TYPES } from "@/types";
import { ds } from "@/lib/ui/classes";
import { WeeklyHabitCard } from "@/components/habit/WeeklyHabitCard";
import { UpgradeCard } from "@/components/billing/UpgradeCard";
import { getAccess } from "@/lib/subscription";
import { nativeWithoutPurchases } from "@/lib/native/server";

type Props = {
 /** `welcome=1` is the end of setup: the first planned week's list. */
 searchParams: Promise<{ week?: string; plan?: string; ready?: string }>;
};

export const dynamic = "force-dynamic";

export default async function GroceryPage({ searchParams }: Props) {
 const params = await searchParams;
 const supabase = await createClient();
 const {
 data: { user },
 } = await supabase.auth.getUser();

 if (!user) {
 return (
 <section>
 <p className="text-sm text-[var(--text-secondary)]">Please log in to view your grocery list.</p>
 </section>
 );
 }

 const [weeks, askedFor, access, native] = await Promise.all([
 getGroceryWeeks(),
 // The plan in the link, if it's theirs. Its own week, whatever the link says.
 params.plan
 ? supabase
 .from("meal_plans")
 .select("id, week_start_date")
 .eq("id", params.plan)
 .eq("user_id", user.id)
 .maybeSingle()
 .then(({ data }) => data)
 : null,
 getAccess(),
 nativeWithoutPurchases(),
 ]);
 // A link to a week opens that week. The Grocery tab opens the one they'd be shopping for.
 const weekStartISO: string =
 askedFor?.week_start_date ??
 (params.week
 ? toLocalISO(plannerWeekStart(params.week))
 : groceryWeekToOpen({
 now: new Date(),
 thisWeekHasList: weeks.thisWeek.hasList,
 nextWeekHasList: weeks.nextWeek.hasList,
 }) === "next"
 ? weeks.nextWeek.weekStart
 : weeks.thisWeek.weekStart);
 const weekStart = plannerWeekStart(weekStartISO);
 const shown = [weeks.thisWeek, weeks.nextWeek].find((week) => week.weekStart === weekStartISO);
 const mealPlanId: string | null =
 askedFor?.id ?? (shown ? shown.mealPlanId : await getMealPlanIdForWeek(weekStartISO));
 // Both weeks matter once next week has a list, or when they're already looking at it.
 const weekSwitch =
 shown && (weeks.nextWeek.hasList || shown === weeks.nextWeek) ? (
 <GroceryWeekSwitch
 thisWeek={weeks.thisWeek.weekStart}
 nextWeek={weeks.nextWeek.weekStart}
 current={shown === weeks.nextWeek ? "next" : "this"}
 />
 ) : null;
 // Once a 7-day trial has ended (lib/billing/access.ts), lists can't be made
 // from the plan any more, but the one they have can still be ticked, added
 // to by hand, shared and deleted. The actions check this themselves.
 const canGenerate = access?.canPlan !== false;
 const trialEndedCard = (
 <UpgradeCard
 placement="grocery"
 title="Your 7-day Pro trial has ended"
 body={
 native
 ? "Making grocery lists from your plan needs BiteSync Pro. You can still tick off, add and remove items on a list you have."
 : "Upgrade to BiteSync Pro to make grocery lists from your plan. You can still tick off, add and remove items on a list you have."
 }
 native={native}
 />
 );

 let scopeDays: number[] | null = null;
 if (mealPlanId) {
 const { data: planScopeRow, error: scopeErr } = await supabase
 .from("meal_plans")
 .select("grocery_scope_days")
 .eq("id", mealPlanId)
 .maybeSingle();
 if (!scopeErr && planScopeRow) {
 scopeDays = (planScopeRow.grocery_scope_days ?? null) as number[] | null;
 }
 }

  const subtitle = formatGrocerySubtitle(weekStart, scopeDays);

 if (!mealPlanId) {
 const fallbackSubtitle = formatWeekLabel(weekStart);
 return (
 <div className={`${ds.mobilePage} ${ds.pageContent}`}>
 <GroceryHeader weekSwitch={weekSwitch} subtitle={fallbackSubtitle} total={0} checked={0} />
 <div className={`${ds.mobileGutter} ${ds.overlap}`}>
 {canGenerate ? <GroceryEmptyState weekStart={weekStartISO} /> : trialEndedCard}
 </div>
 </div>
 );
 }

 const { data } = await getGroceryItems(mealPlanId);
 const groceryItems = data ?? [];
 const { data: entries } = await supabase
 .from("meal_plan_entries")
 .select("day_of_week, meal_type, recipe_id")
 .eq("meal_plan_id", mealPlanId)
 .not("recipe_id","is", null);
 const total = groceryItems.length;
 const checked = groceryItems.filter((item) => item.is_checked).length;
 const filledDays = Array.from(new Set((entries ?? []).map((entry) => entry.day_of_week))).sort((a, b) => a - b);
 const mealTypeSet = new Set((entries ?? []).map((entry) => entry.meal_type));
 const filledMealTypes = MEAL_TYPES.filter((mealType) => mealTypeSet.has(mealType));
 const tracking = (
 <TrackView
 name="grocery_viewed"
 view={mealPlanId}
 props={{ week: weekRelation(weekStartISO), has_list: total > 0 }}
 />
 );
 const headerActions = (
 <GroceryListActions
 mealPlanId={mealPlanId}
 weekStart={weekStartISO}
 filledDays={filledDays}
 filledMealTypes={filledMealTypes}
 items={groceryItems}
 weekLabel={subtitle}
 canGenerate={canGenerate}
 />
 );

 if (total === 0) {
 return (
 <GroceryTicksProvider items={groceryItems} listId={mealPlanId}>
 {tracking}
 <div className={`${ds.mobilePage} ${ds.pageContent}`}>
 {/* With no list and no way to make one, Delete list is all that would be left. */}
 <GroceryHeader weekSwitch={weekSwitch} subtitle={subtitle} total={0} checked={0} actions={canGenerate ? headerActions : undefined} />
 <div className={`${ds.mobileGutter} ${ds.overlap} space-y-4`}>
 {canGenerate ? <GroceryEmptyState weekStart={weekStartISO} /> : trialEndedCard}
 <ManualGroceryAdd mealPlanId={mealPlanId} />
 </div>
 </div>
 </GroceryTicksProvider>
 );
 }

 // Ticks show from the page's own state (GroceryTicksProvider), not this
 // render: a tick saves without re-rendering the page.
 return (
 <GroceryTicksProvider items={groceryItems} listId={mealPlanId}>
 {tracking}
 <div className={`${ds.mobilePage} ${ds.pageContent}`}>
 <GroceryHeader weekSwitch={weekSwitch} subtitle={subtitle} total={total} checked={checked} actions={headerActions} />
 <GroceryDoneBanner />
 <div className={`${ds.mobileGutter} ${ds.overlap} space-y-2`}>
 {/* The moment someone has just planned their first week is when a
 reminder for the next one makes most sense. */}
 {params.ready === "1" ? <WeeklyHabitCard placement="welcome" /> : null}
 {/* Keyed by plan, so switching weeks starts the other list in its own order. */}
 <GroceryChecklist key={mealPlanId} items={groceryItems} mealPlanId={mealPlanId} />
 {mealPlanId ? (
 <div className="pt-4">
 <ManualGroceryAdd mealPlanId={mealPlanId} />
 </div>
 ) : null}
 </div>
 </div>
 </GroceryTicksProvider>
 );
}
