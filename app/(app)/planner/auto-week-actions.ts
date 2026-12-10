"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

/**
 * "Looks good" on a week the Friday job planned (lib/planner/auto-week.ts):
 * hides its "Planned for you" note on the planner and on Today.
 */
export async function keepAutoPlannedWeek(mealPlanId: string): Promise<{ error: string } | { success: true }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Please sign in again." };

  const { error } = await supabase
    .from("meal_plans")
    .update({ auto_plan_seen_at: new Date().toISOString() })
    .eq("id", mealPlanId)
    .eq("user_id", user.id);
  if (error) {
    console.error("[keepAutoPlannedWeek]", error.message);
    return { error: "Couldn't save that. Please try again." };
  }
  revalidatePath("/planner");
  revalidatePath("/today");
  return { success: true };
}
