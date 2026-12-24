"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getProfile } from "@/lib/supabase/profile";
import { createClient } from "@/lib/supabase/server";
import { getAccess } from "@/lib/subscription";
import { planningAccessError } from "@/lib/supabase/meal-plans";
import { toUserFacingError } from "@/lib/errors/userFacing";
import type { SupabaseClient } from "@supabase/supabase-js";
import { FIRST_RUN_STEP } from "@/lib/onboarding/first-run";
import { goalsFromProfile, seedStarterLibrary } from "@/lib/onboarding/starterLibrary";
import { resolveUserToday } from "@/lib/onboarding/firstWeeks";
import { planUpcomingWeeks } from "@/lib/planner/upcoming-weeks";

async function requireUserId() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized" as const, supabase, userId: null as null };
  return { supabase, userId: user.id };
}

export async function advanceOnboardingStep(step: number) {
  const { supabase, userId, error } = await requireUserId();
  if (error || !userId) return { error: error ?? "Unauthorized" };

  const { error: updateError } = await supabase
    .from("profiles")
    .update({ onboarding_step: step })
    .eq("id", userId);

  if (updateError) return { error: toUserFacingError(updateError, "profile", "updateProfile") };

  revalidatePath("/onboarding");
  revalidatePath("/today");
  return { success: true as const, step };
}

/**
 * Every skipper used to land on an empty planner, and none of them ever
 * planned a meal. Now skipping still gets them a starter library and their
 * first weeks planned from it, with the standard planner (no AI, a few
 * seconds). Best effort: a failure here is logged and the skip goes ahead.
 * Once a trial has ended there is neither (no new recipes, no planning), and
 * the skip still finishes setup so the account isn't held at onboarding.
 */
async function setUpStarterWeek(supabase: SupabaseClient, userId: string, localDate?: string) {
  try {
    const [profile, access] = await Promise.all([getProfile(), getAccess()]);
    if (!access?.canAddRecipes || !access.canPlan) return;
    await seedStarterLibrary(supabase, userId, { profile, isPro: access.hasPro });

    const planned = await planUpcomingWeeks({
      supabase,
      goals: goalsFromProfile(profile),
      today: resolveUserToday(localDate),
      useAiForMainWeek: false,
      onlyIfEmpty: true,
    });
    if ("error" in planned) console.warn("[skipFirstRun] starter week not planned:", planned.error);
  } catch (err) {
    console.warn("[skipFirstRun] starter setup failed:", err instanceof Error ? err.message : err);
  }
}

/** `localDate` is the user's own date (YYYY-MM-DD) from their browser. */
export async function skipFirstRun(currentStep: number, localDate?: string) {
  const { supabase, userId, error } = await requireUserId();
  if (error || !userId) return { error: error ?? "Unauthorized" };

  await setUpStarterWeek(supabase, userId, localDate);

  const { error: updateError } = await supabase
    .from("profiles")
    .update({
      has_completed_onboarding: true,
      first_run_skipped: true,
      onboarding_step: Math.max(1, Math.min(currentStep, FIRST_RUN_STEP.LIBRARY)),
    })
    .eq("id", userId);

  if (updateError) return { error: toUserFacingError(updateError, "profile", "updateProfile") };

  revalidatePath("/onboarding");
  revalidatePath("/today");
  revalidatePath("/planner");
  return { success: true as const };
}

export async function completeFirstRun() {
  const { supabase, userId, error } = await requireUserId();
  if (error || !userId) return { error: error ?? "Unauthorized" };

  const { error: updateError } = await supabase
    .from("profiles")
    .update({
      has_completed_onboarding: true,
      first_run_completed: true,
      first_run_skipped: false,
      onboarding_step: FIRST_RUN_STEP.DONE,
    })
    .eq("id", userId);

  if (updateError) return { error: toUserFacingError(updateError, "profile", "updateProfile") };

  revalidatePath("/onboarding");
  revalidatePath("/today");
  revalidatePath("/planner");
  revalidatePath("/recipes");
  revalidatePath("/grocery");
  return { success: true as const };
}

/** Targets are saved by now. The starter recipes wait for the next screen, which asks what they like. */
export async function finishOnboardingStep1() {
  return advanceOnboardingStep(FIRST_RUN_STEP.LIBRARY);
}

/**
 * The end of setup: starter recipes from what they tapped, the first weeks
 * planned from those, and the grocery list. Then straight to the week.
 *
 * Uses the standard planner on every plan. The AI one took 30 to 50 seconds,
 * and the standard one lands days on target about as often in a few seconds
 * from the same recipes. AI weeks are one tap away on the planner.
 *
 * `picks` are ids from lib/onboarding/tastes, checked on the server.
 * `localDate` is the user's own date (YYYY-MM-DD) from their browser.
 */
export async function planFirstWeek(input: { picks?: string[]; localDate?: string }) {
  const { supabase, userId, error } = await requireUserId();
  if (error || !userId) return { error: error ?? "Unauthorized" };
  // A trial that ended can still finish setup (the wizard offers that), but
  // not plan. needsPro lets the wizard switch to that.
  const blocked = await planningAccessError();
  if (blocked) return { error: blocked, needsPro: true as const };

  const [profile, access] = await Promise.all([getProfile(), getAccess()]);
  if (access?.canAddRecipes) {
    try {
      // Does nothing if they already have recipes.
      await seedStarterLibrary(supabase, userId, { profile, isPro: access.hasPro, picks: input.picks });
    } catch (err) {
      console.warn("[planFirstWeek] starter recipes failed:", err instanceof Error ? err.message : err);
      return { error: "We couldn’t make your recipes just now. Please try again." };
    }
  }

  const planned = await planUpcomingWeeks({
    supabase,
    goals: goalsFromProfile(profile),
    today: resolveUserToday(input.localDate),
    useAiForMainWeek: false,
    // Skipping setup already gave them a week, and they may have changed it.
    // Coming back to finish must not replace those meals. A new account's
    // retry after a failed plan still starts the week again.
    onlyIfEmpty: profile?.has_completed_onboarding === true,
  });
  if ("error" in planned) return { error: planned.error };

  const complete = await completeFirstRun();
  if ("error" in complete && complete.error) return complete;

  const params = new URLSearchParams({
    week: planned.mainWeekStart,
    welcome: "1",
    picks: String(input.picks?.length ?? 0),
  });
  if (planned.restOfWeekPlanned) params.set("rest", "1");
  if (planned.mainWeekKept) params.set("kept", "1");
  redirect(`/planner?${params}`);
}

export async function getOnboardingProfile() {
  return getProfile();
}
