import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/supabase/profile";
import { getAccess } from "@/lib/subscription";
import { nativeWithoutPurchases } from "@/lib/native/server";
import { FirstRunWizard } from "@/components/onboarding/FirstRunWizard";
import { clampFirstRunStep, FIRST_RUN_STEP } from "@/lib/onboarding/first-run";
import { tasteGroups } from "@/lib/onboarding/tastes";
import { hardConstraintsFromPreferences } from "@/lib/recipes/bulkFillLibrary";
import { initialDietaryPreferencesFromProfile } from "@/lib/dietary/constraints";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
// Setup's last step makes the starter recipes and plans up to two weeks in one
// server action, which runs under this page's time limit (see app/(app)/planner).
export const maxDuration = 60;

export default async function OnboardingPage() {
  let profile = null;
  try {
    profile = await getProfile();
  } catch (error) {
    console.error("[onboarding] getProfile failed", error);
  }
  if (profile?.first_run_completed) {
    redirect("/today");
  }

  const supabase = await createClient();
  const [
    {
      data: { user },
    },
    access,
    native,
  ] = await Promise.all([supabase.auth.getUser(), getAccess(), nativeWithoutPurchases()]);

  let recipeCount = 0;
  if (user) {
    const { count } = await supabase
      .from("recipes")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .is("archived_at", null);
    recipeCount = count ?? 0;
  }

  const resumeStep = clampFirstRunStep(profile?.onboarding_step) >= FIRST_RUN_STEP.LIBRARY ? 2 : 1;

  // A trial that ended can save its targets and finish setup, but not plan.
  return (
    <FirstRunWizard
      profile={profile}
      canPlan={access?.canPlan ?? true}
      native={native}
      recipeCount={recipeCount}
      tasteGroups={tasteGroups(hardConstraintsFromPreferences(initialDietaryPreferencesFromProfile(profile)))}
      key={resumeStep}
    />
  );
}
