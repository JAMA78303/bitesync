import { createClient } from "@/lib/supabase/server";
import { getOrCreateMealPlan } from "@/lib/supabase/meal-plans";
import { generateGroceryList } from "@/lib/supabase/grocery";
import { getProfile } from "@/lib/supabase/profile";
import { canUseAiWeekPlan, getAccess } from "@/lib/subscription";
import { goalsFromProfile } from "@/lib/onboarding/starterLibrary";
import { weekIsEmpty } from "@/lib/planner/upcoming-weeks";
import { generateAIWeekPlan, generateHeuristicWeekPlan } from "@/app/(app)/planner/ai-actions";
import { recordAppEvent } from "@/lib/analytics/recordAppEvent";
import { MEAL_TYPES } from "@/types";
import {
  autoWeekAccountSkip,
  autoWeekPlannerSkip,
  finishedSetup,
  nextWeekStart,
  type AutoWeekResult,
} from "@/lib/planner/auto-week-rules";

/**
 * Plans next week for whoever createClient() acts as. Called by the Friday job
 * inside runWithSupabaseClient (lib/supabase/acting-user.ts), and safe to call
 * again: a week that has meals is left alone.
 *
 * Every query on this path is scoped to the user by itself, as that job's
 * client skips row level security (checked 9 Dec 2026): meal_plans and
 * recipes filter on user_id; entries, grocery items, ingredients and
 * nutrition go through plan or recipe ids that came from those.
 */
export async function autoPlanNextWeek(now: Date): Promise<AutoWeekResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { status: "error", error: "No user" };

  const [access, profile] = await Promise.all([getAccess(), getProfile()]);
  const accountSkip = autoWeekAccountSkip({
    hasPro: Boolean(access?.hasPro),
    canPlan: Boolean(access?.canPlan),
    finishedSetup: finishedSetup(profile),
  });
  if (accountSkip) return { status: "skipped", reason: accountSkip };

  const weekStart = nextWeekStart(now);
  const { data: existing, error: existingError } = await supabase
    .from("meal_plans")
    .select("id")
    .eq("user_id", user.id)
    .eq("week_start_date", weekStart)
    .maybeSingle();
  if (existingError) return { status: "error", error: existingError.message };
  const nextWeekHasMeals = existing ? !(await weekIsEmpty(supabase, existing.id as string)) : false;

  const { data: lastAuto, error: lastAutoError } = await supabase
    .from("meal_plans")
    .select("id")
    .eq("user_id", user.id)
    .not("auto_planned_at", "is", null)
    .lt("week_start_date", weekStart)
    .order("week_start_date", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lastAutoError) return { status: "error", error: lastAutoError.message };
  const lastAutoWeekCleared = lastAuto ? await weekIsEmpty(supabase, lastAuto.id as string) : false;

  const plannerSkip = autoWeekPlannerSkip({ nextWeekHasMeals, lastAutoWeekCleared });
  if (plannerSkip) return { status: "skipped", reason: plannerSkip };

  const { count: recipeCount } = await supabase
    .from("recipes")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .is("archived_at", null);
  if (!recipeCount) return { status: "skipped", reason: "no-recipes" };

  const plan = existing ?? (await getOrCreateMealPlan(weekStart)).data;
  if (!plan) return { status: "error", error: "Could not create next week's plan" };
  const mealPlanId = plan.id as string;

  // Claude on Pro, and on a trial until its AI plans are used up, as on the
  // one-tap card (app/(app)/planner/upcoming-actions.ts).
  const ai = await canUseAiWeekPlan();
  const goals = goalsFromProfile(profile);
  const week = ai ? await generateAIWeekPlan({ mealPlanId, goals }) : await generateHeuristicWeekPlan({ mealPlanId, goals });
  if ("error" in week && week.error) return { status: "error", error: week.error };
  if (await weekIsEmpty(supabase, mealPlanId)) return { status: "error", error: "The planner saved no meals" };

  // The week is what matters; a grocery list that fails can be made from the planner.
  const grocery = await generateGroceryList(mealPlanId, [0, 1, 2, 3, 4, 5, 6], [...MEAL_TYPES]);
  if ("error" in grocery && grocery.error) console.warn("[auto-week] grocery list not made:", grocery.error);

  const { error: markError } = await supabase
    .from("meal_plans")
    .update({ auto_planned_at: new Date().toISOString() })
    .eq("id", mealPlanId)
    .eq("user_id", user.id);
  if (markError) console.warn("[auto-week] auto_planned_at not set:", markError.message);

  await recordAppEvent({ name: "week_auto_planned", props: { ai }, userId: user.id, platform: null });
  return { status: "planned", weekStart, ai };
}
