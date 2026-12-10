import type { SupabaseClient } from "@supabase/supabase-js";
import { weekIsEmpty } from "@/lib/planner/upcoming-weeks";
import { addDays, getMonday, toLocalISO } from "@/lib/utils/dates";

export type AutoPlannedWeek = { weekStart: string; isNextWeek: boolean };

/**
 * The week Today should say was planned for them (lib/planner/auto-week.ts):
 * this week or next, planned by the Friday job, not yet kept with "Looks
 * good", and not cleared. Next week first, as it's the newer one.
 */
export async function autoPlannedWeekToShow(
  supabase: SupabaseClient,
  userId: string,
  today: Date,
): Promise<AutoPlannedWeek | null> {
  const thisWeek = toLocalISO(getMonday(today));
  const nextWeek = toLocalISO(addDays(getMonday(today), 7));
  const { data, error } = await supabase
    .from("meal_plans")
    .select("id, week_start_date")
    .eq("user_id", userId)
    .in("week_start_date", [thisWeek, nextWeek])
    .not("auto_planned_at", "is", null)
    .is("auto_plan_seen_at", null)
    .order("week_start_date", { ascending: false });
  // Before sql/2026-12-09_week_autofill.sql has run the columns don't exist.
  if (error || !data) return null;

  for (const plan of data) {
    if (await weekIsEmpty(supabase, plan.id as string)) continue;
    const weekStart = String(plan.week_start_date);
    return { weekStart, isNextWeek: weekStart === nextWeek };
  }
  return null;
}
