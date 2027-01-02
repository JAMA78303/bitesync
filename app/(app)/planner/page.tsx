import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { plannerWeekStart, toLocalISO, addDays, isCurrentWeek, weekRelation } from "@/lib/utils/dates";
import { fetchRecipeNutritionMap } from "@/lib/supabase/recipe-nutrition-query";
import { getOrCreateMealPlan, getMealPlanForWeek, getMealPlanEntries } from "@/lib/supabase/meal-plans";
import { buildGridFromEntries } from "@/lib/planner/build-grid";
import { initialDietaryPreferencesFromProfile } from "@/lib/dietary/constraints";
import { getProfile } from "@/lib/supabase/profile";
import { getDailyCalorieTarget, getDailyProteinTarget } from "@/lib/utils/nutrition-targets";
import { getAccess } from "@/lib/subscription";
import { nativeWithoutPurchases } from "@/lib/native/server";
import { UpgradeCard } from "@/components/billing/UpgradeCard";
import { PlannerGrid, type PlannerFastingDay } from "@/components/planner/PlannerGrid";
import { WeekNav } from "@/components/planner/WeekNav";
import { GenerateListButton } from "@/components/planner/GenerateListButton";
import { GenerateAIWeekPlanButton } from "@/components/planner/GenerateAIWeekPlanButton";
import { PlannerMicroSummary } from "@/components/planner/PlannerMicroSummary";
import { getWeeklyMicroAnalysis } from "@/lib/supabase/nutrition";
import { ds } from "@/lib/ui/classes";
import { formatClock } from "@/lib/fasting/isoDate";
import { getFastingSettings } from "@/lib/fasting/server";
import { fastingDayCalorieTarget, fastingDayIndexes, timesForDay } from "@/lib/fasting/settings";
import { DAY_NAMES, MEAL_TYPES } from "@/types";
import { AutoPlannedWeekNote } from "@/components/planner/AutoPlannedWeekNote";
import { FirstWeekReadyNote } from "@/components/planner/FirstWeekReadyNote";
import { WeeklyHabitCard } from "@/components/habit/WeeklyHabitCard";
import { TrackView } from "@/components/analytics/TrackView";
import { FirstRunWelcomeAnalytics } from "@/components/onboarding/FirstRunWelcomeAnalytics";

type Props = { searchParams: Promise<{ week?: string; welcome?: string; rest?: string; kept?: string }> };

export const dynamic = "force-dynamic";
// The AI week plan is a server action posted to this page, so it runs under
// this page's function time limit. Vercel's default is 10–15 s on non-Fluid
// plans — less than one Claude call. Every AI plan attempt that ran past it
// was killed mid-flight: no toast, no fallback, no log row, an empty week.
// 60 s is accepted on every plan and is above the planner's worst case
// (40 s Claude ceiling plus a few seconds to apply).
export const maxDuration = 60;

export default async function PlannerPage({ searchParams }: Props) {
 const [supabase, params, access] = await Promise.all([createClient(), searchParams, getAccess()]);
 if (!access) redirect("/login");
 // A trial that ended without paying (lib/billing/access.ts) can look back at
 // its weeks but not change them. Every planning action refuses on its own;
 // this only stops the page offering controls that would fail.
 const readOnly = !access.canPlan;

 // Midday, not midnight: these Dates go to the browser (WeekNav, PlannerGrid).
 const weekStart = plannerWeekStart(params.week);

 const weekStartISO = toLocalISO(weekStart);
 const weekDates = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
 const today = new Date();
 const currentWeek = isCurrentWeek(weekStart);
 const initialActiveDay = currentWeek ? (today.getDay() === 0 ? 6 : today.getDay() - 1) : 0;

 const {
 data: { user },
 } = await supabase.auth.getUser();
 const [{ data: recipes }, mealPlanResult, profile, native, fastingSettings] = await Promise.all([
 supabase
 .from("recipes")
 .select("id,name,fits_vegetarian,fits_vegan,fits_gluten_free")
 .is("archived_at", null)
 .order("name"),
 // Read only: looking at a week it never planned shouldn't create a plan row.
 readOnly
 ? getMealPlanForWeek(weekStartISO).then((plan) => ({ data: plan, error: null }))
 : getOrCreateMealPlan(weekStartISO),
 getProfile(),
 nativeWithoutPurchases(),
 user ? getFastingSettings(supabase, user.id) : Promise.resolve(null),
 ]);
 const { data: mealPlan, error } = mealPlanResult;

 if (error || (!mealPlan && !readOnly)) {
 return (
 <div className={ds.mobilePage}>
 <div className={ds.gradientHeader}>
 <span className={ds.kicker}>YOUR WEEK IN SYNC</span>
 <h1 className={ds.pageTitle}>Weekly Plan</h1>
 </div>
 <div className={`${ds.mobileGutter} ${ds.overlap} space-y-3 ${ds.pageContent}`}>
 <p className={`${ds.warnCallout} rounded-2xl px-3 py-2 text-sm`}>
 Could not load your planner yet. Check that the database schema and RLS policies are applied, then
 refresh.
 </p>
 {error ? (
 <pre className="overflow-x-auto rounded-md bg-[var(--surface-elevated)] p-3 text-xs text-[var(--text-primary)]">{error}</pre>
 ) : null}
 </div>
 </div>
 );
 }

 // Null only when read only and nothing was ever planned for this week.
 const mealPlanId = mealPlan?.id ?? null;
 const recipeIds = (recipes ?? []).map((r) => r.id);
 const [nutritionMap, { data: entries }, ingResult] = await Promise.all([
 recipes && recipes.length > 0 ? fetchRecipeNutritionMap(supabase, recipeIds) : new Map(),
 mealPlanId ? getMealPlanEntries(mealPlanId) : Promise.resolve({ data: [] }),
 recipeIds.length
 ? supabase.from("recipe_ingredients").select("recipe_id,name").in("recipe_id", recipeIds)
 : Promise.resolve({ data: [] as { recipe_id: string; name: string }[] | null }),
 ]);

 const ingredientNamesByRecipe = new Map<string, string[]>();
 for (const row of ingResult.data ?? []) {
 const rid = String(row.recipe_id ??"");
 if (!rid) continue;
 const cur = ingredientNamesByRecipe.get(rid) ?? [];
 cur.push(String(row.name ??""));
 ingredientNamesByRecipe.set(rid, cur);
 }

 const formattedRecipes = (recipes ?? []).map((r) => {
 const n = nutritionMap.get(r.id);
 return {
 id: r.id,
 name: r.name,
 calories: n?.calories ?? null,
 fits_vegetarian: r.fits_vegetarian,
 fits_vegan: r.fits_vegan,
 fits_gluten_free: r.fits_gluten_free,
 ingredientNames: ingredientNamesByRecipe.get(r.id) ?? [],
 };
 });
 const dailyCalorieTarget = getDailyCalorieTarget(profile);
 const dailyProteinTarget = getDailyProteinTarget(profile);
 // Ramadan mode and other fasting days: suhoor and iftar times, and a day's
 // own calorie target when the safety screen asked for no deficit.
 const fastingIndexes = new Set(fastingDayIndexes(fastingSettings, weekStartISO));
 const fastingDays: (PlannerFastingDay | null)[] = weekDates.map((date, day) => {
 if (!fastingSettings || !fastingIndexes.has(day)) return null;
 const times = timesForDay(fastingSettings, toLocalISO(date));
 const kcal = dailyCalorieTarget ? fastingDayCalorieTarget(profile, fastingSettings, dailyCalorieTarget) : null;
 return {
 suhoorEnds: times ? formatClock(times.fajr, fastingSettings.timeZone) : null,
 iftarAt: times ? formatClock(times.maghrib, fastingSettings.timeZone) : null,
 calorieTarget: kcal && kcal !== dailyCalorieTarget ? kcal : null,
 };
 });
 const dietPrefs = profile
 ? {
 follows_vegetarian: Boolean(profile.follows_vegetarian),
 follows_vegan: Boolean(profile.follows_vegan),
 follows_gluten_free: Boolean(profile.follows_gluten_free),
 }
 : null;
 const dietaryPreferences = initialDietaryPreferencesFromProfile(profile);
 const grid = buildGridFromEntries(entries ?? []);
 const plannerEntries = entries ?? [];
 // Planned as a normal day before it became a fasting day.
 const fastingDaysWithLunch = [...fastingIndexes].filter((day) =>
 plannerEntries.some((e) => e.day_of_week === day && e.meal_type ==="lunch" && (e.recipe_id != null || !!e.quick_add_name)),
 );
 const filledDays = Array.from({ length: 7 }, (_, day) => {
 const hasEntry = plannerEntries.some(
 (entry) => entry.day_of_week === day && (entry.recipe_id != null || !!entry.quick_add_name),
 );
 return hasEntry ? day : -1;
 }).filter((d) => d !== -1);
 const filledMealTypes = MEAL_TYPES.filter((mealType) =>
 plannerEntries.some(
 (entry) => entry.meal_type === mealType && (entry.recipe_id != null || !!entry.quick_add_name),
 ),
 );
 // Planned by the Friday job (lib/planner/auto-week.ts) and not yet kept or cleared.
 const autoPlan = mealPlan as { auto_planned_at?: string | null; auto_plan_seen_at?: string | null } | null;
 const showAutoWeekNote =
 !readOnly && Boolean(autoPlan?.auto_planned_at) && !autoPlan?.auto_plan_seen_at && filledDays.length > 0;
 // Straight from setup (planFirstWeek in app/onboarding/actions.ts).
 const showFirstWeekNote = params.welcome === "1" && !readOnly && filledDays.length > 0;
 let microAnalysis: Awaited<ReturnType<typeof getWeeklyMicroAnalysis>> = null;
 if (access.hasPro && mealPlanId) {
 try {
 const sex = profile?.sex ==="female" ?"female" :"male";
 microAnalysis = await getWeeklyMicroAnalysis(mealPlanId, weekStartISO, { sex, age: profile?.age });
 } catch (err) {
 console.error("Micro analysis failed:", err);
 }
 }

 return (
 <div className={ds.mobilePage}>
 <TrackView
 name="week_viewed"
 view={mealPlanId ?? weekStartISO}
 props={{ where: "planner", week: weekRelation(weekStartISO), planned: filledDays.length > 0 }}
 />
 <div className={ds.gradientHeader}>
 <span className={ds.kicker}>YOUR WEEK IN SYNC</span>
 <h1 className={`mb-1.5 ${ds.pageTitle}`}>Weekly Plan</h1>
 <p className={ds.pageSubtitle}>Plan your meals, generate your list</p>
 <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
 <WeekNav weekStart={weekStart} onGradient />
 {mealPlanId && !readOnly ? (
 <GenerateListButton
 mealPlanId={mealPlanId}
 weekStart={weekStartISO}
 filledDays={filledDays}
 filledMealTypes={filledMealTypes}
 onGradient
 />
 ) : null}
 </div>
 </div>

 <div className={`${ds.mobileGutter} ${ds.overlap} space-y-4 ${ds.pageContent}`}>
 {params.welcome === "1" ? (
 <Suspense fallback={null}>
 <FirstRunWelcomeAnalytics />
 </Suspense>
 ) : null}
 {showFirstWeekNote && mealPlanId ? (
 <FirstWeekReadyNote
 mealPlanId={mealPlanId}
 weekStart={weekStartISO}
 isNextWeek={!currentWeek}
 restOfWeekPlanned={params.rest === "1"}
 weekKept={params.kept === "1"}
 startsOn={currentWeek && filledDays[0] > 0 ? DAY_NAMES[filledDays[0]] : null}
 calorieTarget={dailyCalorieTarget}
 proteinTarget={dailyProteinTarget}
 />
 ) : null}
 {/* iPhone app only: they can see their week, so it's clear what a dinner
 reminder would say. */}
 {showFirstWeekNote ? <WeeklyHabitCard placement="planner" /> : null}

 {readOnly ? (
 <UpgradeCard
 placement="planner"
 title="Your 7-day Pro trial has ended"
 body={
 native
 ? "Your planned weeks are still here to look back on. Planning new weeks, adding meals and making grocery lists need BiteSync Pro."
 : "Your planned weeks are still here to look back on. Upgrade to BiteSync Pro to plan new weeks, add meals and make grocery lists."
 }
 native={native}
 />
 ) : mealPlanId ? (
          <GenerateAIWeekPlanButton
            plan={access.plan}
            mealPlanId={mealPlanId}
            goals={{
              calorieTarget: dailyCalorieTarget,
              proteinTarget: dailyProteinTarget,
              followsVegetarian: Boolean(profile?.follows_vegetarian),
              followsVegan: Boolean(profile?.follows_vegan),
              followsGlutenFree: Boolean(profile?.follows_gluten_free),
            }}
          />
 ) : null}

 {showAutoWeekNote && mealPlanId ? <AutoPlannedWeekNote mealPlanId={mealPlanId} weekStart={weekStartISO} /> : null}

 {fastingDaysWithLunch.length && !readOnly ? (
 <p className={`${ds.infoCallout} rounded-2xl px-4 py-3 text-sm`}>
 {fastingDaysWithLunch.length === 1 ? "A fasting day this week was" : `${fastingDaysWithLunch.length} fasting days this week were`}{" "}
 planned as normal days. Generate the plan again to get suhoor, iftar and a late snack.
 </p>
 ) : null}

 <PlannerGrid
 grid={grid}
 entries={plannerEntries}
 mealPlanId={mealPlanId ?? ""}
 recipes={formattedRecipes}
 weekDates={weekDates}
 weekStartIso={weekStartISO}
 initialActiveDay={initialActiveDay}
 dailyCalorieTarget={dailyCalorieTarget}
 dailyProteinTarget={dailyProteinTarget}
 dietPrefs={dietPrefs}
 dietaryPreferences={dietaryPreferences}
 readOnly={readOnly}
 fastingDays={fastingDays}
 />

 {microAnalysis ? (
 <PlannerMicroSummary analysis={microAnalysis} weekStartISO={weekStartISO} />
 ) : null}

 {!microAnalysis && access.hasPro ? (
 <Link href={`/nutrition?week=${weekStartISO}`} className="block text-sm font-medium text-[var(--brand-primary)]">
 Add meals to see nutrition analysis →
 </Link>
 ) : null}
 </div>
 </div>
 );
}
