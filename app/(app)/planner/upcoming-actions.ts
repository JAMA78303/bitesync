"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/supabase/profile";
import { canUseAiWeekPlan, getAccess } from "@/lib/subscription";
import { planningAccessError } from "@/lib/supabase/meal-plans";
import { goalsFromProfile } from "@/lib/onboarding/starterLibrary";
import { resolveUserToday } from "@/lib/onboarding/firstWeeks";
import { planUpcomingWeeks } from "@/lib/planner/upcoming-weeks";
import { addDaysISO, daysBetweenISO, isIsoDate, weekdayIndexISO } from "@/lib/fasting/isoDate";
import { DINNER_REMINDER_DAYS, freezerFood, type UpcomingDinner } from "@/lib/native/dinnerReminders";

/**
 * "Plan next week in one tap", from the Sunday reminder and the Today card.
 * Only fills a week that is still empty, so a second tap (or a refresh of the
 * reminder link) never replaces meals the user has already planned or edited.
 * `localDate` is the user's own date (YYYY-MM-DD) from their browser.
 */
export async function planUpcomingWeek(localDate?: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Please sign in again." };

  // Before anything is created: a trial that ended can't plan.
  const blocked = await planningAccessError();
  if (blocked) return { error: blocked };

  // Claude on Pro, and on a trial until its AI plans are used up.
  const [profile, useAi] = await Promise.all([getProfile(), canUseAiWeekPlan()]);
  const planned = await planUpcomingWeeks({
    supabase,
    goals: goalsFromProfile(profile),
    today: resolveUserToday(localDate),
    useAiForMainWeek: useAi,
    onlyIfEmpty: true,
  });
  if ("error" in planned) return { error: planned.error };

  revalidatePath("/today");
  revalidatePath("/planner");
  revalidatePath("/grocery");
  return { success: true as const, weekStart: planned.mainWeekStart };
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Which of these weeks (Mondays, YYYY-MM-DD) already have meals, and whether
 * the account can plan at all. The iPhone app asks before scheduling its
 * Sunday reminders, so a planned week gets none, the same rule as the web
 * push (app/api/cron/push-reminders), and an account whose trial has ended
 * gets none either.
 */
export async function getPlannedWeekStarts(weekStarts: string[]) {
  const access = await getAccess();
  if (!access) return { error: "Please sign in again." };
  const canPlan = access.canPlan;
  // A trial that ends in "expired" stops planning then, so the phone shouldn't
  // schedule Sunday reminders past it (they'd promise a plan it can't make).
  const planUntil = access.plan === "trial" && access.trialThen === "expired" ? access.trialEndsAt : null;

  const weeks = weekStarts.filter((w) => ISO_DATE.test(w)).slice(0, 8);
  // Can't plan: no reminders are scheduled, so which weeks have meals doesn't matter.
  if (!weeks.length || !canPlan) return { success: true as const, planned: [] as string[], canPlan, planUntil };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Please sign in again." };

  const { data: plans, error } = await supabase
    .from("meal_plans")
    .select("id, week_start_date")
    .eq("user_id", user.id)
    .in("week_start_date", weeks);
  if (error) return { error: error.message };
  if (!plans?.length) return { success: true as const, planned: [] as string[], canPlan, planUntil };

  const { data: entries, error: entriesError } = await supabase
    .from("meal_plan_entries")
    .select("meal_plan_id")
    .in(
      "meal_plan_id",
      plans.map((p) => p.id as string),
    )
    .limit(1000);
  if (entriesError) return { error: entriesError.message };

  const withMeals = new Set((entries ?? []).map((e) => e.meal_plan_id as string));
  const planned = plans.filter((p) => withMeals.has(p.id as string)).map((p) => p.week_start_date as string);
  return { success: true as const, planned: [...new Set(planned)], canPlan, planUntil };
}

type DinnerRow = {
  meal_plan_id: string;
  day_of_week: number;
  eaten_at: string | null;
  skipped_at: string | null;
  recipe: {
    id: string;
    name: string;
    archived_at: string | null;
    recipe_ingredients: { name: string }[] | null;
  } | null;
};

/**
 * The dinners planned from `localToday` (the phone's own date, YYYY-MM-DD) for
 * the iPhone app's dinner reminder: one a day, leaving out any already eaten or
 * skipped. A day further than the reminders go, because each one also looks at
 * the next day's meal.
 */
export async function getUpcomingDinners(localToday: string) {
  if (!isIsoDate(localToday)) return { error: "Couldn't read the date." };
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Please sign in again." };

  const monday = addDaysISO(localToday, -weekdayIndexISO(localToday));
  const { data: plans, error } = await supabase
    .from("meal_plans")
    .select("id, week_start_date")
    .eq("user_id", user.id)
    .in("week_start_date", [monday, addDaysISO(monday, 7), addDaysISO(monday, 14)]);
  if (error) return { error: error.message };
  if (!plans?.length) return { success: true as const, dinners: [] as UpcomingDinner[] };

  const { data: entries, error: entriesError } = await supabase
    .from("meal_plan_entries")
    .select(
      "meal_plan_id, day_of_week, eaten_at, skipped_at, recipe:recipes (id, name, archived_at, recipe_ingredients (name))",
    )
    .in(
      "meal_plan_id",
      plans.map((p) => p.id as string),
    )
    .eq("meal_type", "dinner")
    .not("recipe_id", "is", null)
    .order("slot_index");
  if (entriesError) return { error: entriesError.message };

  const weekStarts = new Map(plans.map((p) => [p.id as string, p.week_start_date as string]));
  const byDate = new Map<string, UpcomingDinner>();
  for (const row of (entries ?? []) as unknown as DinnerRow[]) {
    const weekStart = weekStarts.get(row.meal_plan_id);
    if (!weekStart || !row.recipe || row.eaten_at || row.skipped_at) continue;
    const date = addDaysISO(weekStart, row.day_of_week);
    const ahead = daysBetweenISO(localToday, date);
    if (ahead < 0 || ahead > DINNER_REMINDER_DAYS || byDate.has(date)) continue;
    byDate.set(date, {
      date,
      recipeId: row.recipe.archived_at ? null : row.recipe.id,
      name: row.recipe.name,
      defrost: freezerFood((row.recipe.recipe_ingredients ?? []).map((i) => i.name)),
    });
  }
  return { success: true as const, dinners: [...byDate.values()] };
}
