"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { TDEEForm } from "@/components/settings/TDEEForm";
import { DietaryPreferencesPicker } from "@/components/settings/DietaryPreferencesPicker";
import { TastePicker } from "@/components/onboarding/TastePicker";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/shared/Logo";
import { UpgradeCard } from "@/components/billing/UpgradeCard";
import {
  completeFirstRun,
  finishOnboardingStep1,
  planFirstWeek,
  skipFirstRun,
} from "@/app/onboarding/actions";
import { initialDietaryPreferencesFromProfile } from "@/lib/dietary/constraints";
import {
  FIRST_RUN_STEP,
  FIRST_RUN_STEP_LABELS,
  clampFirstRunStep,
} from "@/lib/onboarding/first-run";
import { trackFirstRunSkipped, trackFirstRunStepViewed, trackUpgradePrompt } from "@/lib/analytics/events";
import type { TasteGroup, TasteId } from "@/lib/onboarding/tastes";
import { toLocalISO } from "@/lib/utils/dates";
import type { TDEEFormValues } from "@/lib/utils/tdee";
import { ds } from "@/lib/ui/classes";

type ProfileSlice = {
  dietary_preferences?: string[] | null;
  follows_vegetarian?: boolean | null;
  follows_vegan?: boolean | null;
  follows_gluten_free?: boolean | null;
  weight_kg?: number | null;
  height_cm?: number | null;
  age?: number | null;
  sex?: string | null;
  activity_level?: string | null;
  goal?: string | null;
  daily_calorie_target?: number | null;
  daily_protein_target?: number | null;
  onboarding_step?: number | null;
  has_completed_onboarding?: boolean | null;
};

type Props = {
  profile: ProfileSlice | null;
  /** False once a trial has ended without paying: setup can finish, planning can't. */
  canPlan: boolean;
  /** Inside the iPhone app: no link to web checkout. */
  native: boolean;
  recipeCount: number;
  /** Foods and dishes to offer on step 2, already fitted to their diet. */
  tasteGroups: TasteGroup[];
};

const busyNoteClass =
  "rounded-xl bg-[var(--surface-brand-subtle)] px-3 py-2 text-sm text-[var(--text-secondary)]";

function ProgressDots({ step }: { step: 1 | 2 }) {
  return (
    <div className="flex items-center gap-1.5" role="img" aria-label={`Step ${step} of 2`}>
      {[1, 2].map((n) => (
        <div
          key={n}
          className={`h-1.5 rounded-full transition-all ${
            n === step ? "w-6 bg-[var(--brand-primary)]" : n < step ? "w-1.5 bg-[var(--brand-primary)]/60" : "w-1.5 bg-[var(--progress-track)]"
          }`}
        />
      ))}
    </div>
  );
}

/**
 * Step 2 once a trial has ended: recipes and planning need Pro, so
 * the way on is to finish setup without a week. Both buttons finish setup
 * first, because until then every app page, billing included, sends the
 * account back here. For the same reason the card's own billing link is
 * hidden (native) and the button below stands in for it on the web.
 */
function TrialEndedStep({
  native,
  pending,
  onFinish,
}: {
  native: boolean;
  pending: boolean;
  onFinish: (to: "/today" | "/billing") => void;
}) {
  return (
    <div className="space-y-4">
      <UpgradeCard
        placement="onboarding"
        title="Your 7-day Pro trial has ended"
        body={
          native
            ? "Your targets are saved. Adding recipes and planning weeks need BiteSync Pro."
            : "Your targets are saved. Upgrade to BiteSync Pro to add recipes and plan your weeks."
        }
        native
      />
      {native ? null : (
        <Button
          type="button"
          onClick={() => {
            trackUpgradePrompt("onboarding", "clicked");
            onFinish("/billing");
          }}
          disabled={pending}
          className={`${ds.primaryBtn} w-full`}
        >
          See BiteSync Pro
        </Button>
      )}
      <Button
        type="button"
        variant={native ? "default" : "outline"}
        onClick={() => onFinish("/today")}
        disabled={pending}
        className={native ? `${ds.primaryBtn} w-full` : "w-full"}
      >
        Finish setup
      </Button>
    </div>
  );
}

export function FirstRunWizard({ profile, canPlan: canPlanAtLoad, native, recipeCount, tasteGroups }: Props) {
  const router = useRouter();
  // Also turns false if the trial ends while the wizard is open (planning says so).
  const [canPlan, setCanPlan] = useState(canPlanAtLoad);
  const [step, setStep] = useState<1 | 2>(() =>
    clampFirstRunStep(profile?.onboarding_step) >= FIRST_RUN_STEP.LIBRARY ? 2 : 1,
  );
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [picks, setPicks] = useState<TasteId[]>([]);
  // Planning takes a few seconds, so say what is happening rather than just
  // greying out. The ref stops a second tap from starting a second set.
  const [busy, setBusy] = useState<"step1" | "skip" | "week" | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    trackFirstRunStepViewed(step);
  }, [step]);

  const dietary = initialDietaryPreferencesFromProfile(profile);
  // Going back to add a diet can take a food off the list after it was picked.
  const offered = new Set(tasteGroups.flatMap((g) => g.options.map((o) => o.id)));
  const currentPicks = picks.filter((id) => offered.has(id));

  const tdeeDefaults: Partial<TDEEFormValues> | undefined = profile?.weight_kg
    ? {
        weightKg: Number(profile.weight_kg),
        heightCm: Number(profile.height_cm),
        age: Number(profile.age),
        sex: profile.sex as "male" | "female",
        activityLevel: profile.activity_level as TDEEFormValues["activityLevel"],
        goal: profile.goal as TDEEFormValues["goal"],
      }
    : undefined;

  function runBusy(kind: "step1" | "skip" | "week", work: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(kind);
    setError(null);
    startTransition(async () => {
      try {
        await work();
      } finally {
        busyRef.current = false;
        setBusy(null);
      }
    });
  }

  function handleSkip() {
    runBusy("skip", async () => {
      trackFirstRunSkipped(step);
      const result = await skipFirstRun(step, toLocalISO(new Date()));
      if ("error" in result && result.error) {
        setError(result.error);
        return;
      }
      router.push("/today");
      router.refresh();
    });
  }

  function onStep1Complete() {
    runBusy("step1", async () => {
      const result = await finishOnboardingStep1();
      if ("error" in result && result.error) {
        setError(result.error);
        return;
      }
      setStep(2);
    });
  }

  function onPlanWeek() {
    runBusy("week", async () => {
      try {
        // Success redirects to the planned week, so a result here is always an error.
        const result = await planFirstWeek({ picks: currentPicks, localDate: toLocalISO(new Date()) });
        if (result && "needsPro" in result && result.needsPro) {
          setCanPlan(false);
        } else if (result && "error" in result && result.error) {
          setError(result.error);
          // The recipes may have been made before planning failed.
          router.refresh();
        }
      } catch (err) {
        if (err && typeof err === "object" && "digest" in err) return;
        setError("We couldn’t plan your week just now. Please try again.");
      }
    });
  }

  function finishWithoutPlan(to: "/today" | "/billing") {
    setError(null);
    startTransition(async () => {
      const result = await completeFirstRun();
      if ("error" in result && result.error) {
        setError(result.error);
        return;
      }
      router.push(to);
      router.refresh();
    });
  }

  // Step 2's own button plans a week with nothing tapped, so a skip beside it
  // would be the same thing with a worse name. It comes back if planning fails.
  const showSkip = step === 1 || !canPlan || error != null;

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-[var(--header-from)] to-[var(--surface-page)]">
      {/* Slim, so step 1's form starts near the top of a phone screen. The old
          160px emoji header pushed the first question below the fold. */}
      <div className="px-6 pb-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <Logo size="sm" href="" onDark />
      </div>

      <div className="flex flex-1 flex-col rounded-t-3xl bg-[var(--surface-card)] px-6 pt-8 pb-6">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
              Step {step} of 2
            </p>
            <h1 className="mt-1 text-2xl font-bold text-[var(--text-primary)]">
              {step === 2 && !canPlan
                ? "Finish setup"
                : step === 2 && recipeCount > 0
                  ? "Plan your first week"
                  : FIRST_RUN_STEP_LABELS[step]}
            </h1>
          </div>
          {showSkip ? (
            <button
              type="button"
              onClick={handleSkip}
              disabled={isPending}
              className="shrink-0 whitespace-nowrap text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
            >
              {busy === "skip" ? "Setting up…" : "Skip for now"}
            </button>
          ) : null}
        </div>

        {error ? (
          <p
            role="alert"
            className="mb-4 rounded-xl bg-[var(--semantic-error-bg)] px-3 py-2 text-sm text-[var(--semantic-error-text)]"
          >
            {error}
          </p>
        ) : null}

        {busy === "skip" ? (
          <p role="status" className={`mb-4 ${busyNoteClass}`}>
            {canPlan ? "Adding starter recipes and planning your week — a few seconds…" : "Finishing setup…"}
          </p>
        ) : null}

        {step === 1 ? (
          <div className="space-y-5">
            {/* One short screen, goal first, targets shown as soon as they can be
                worked out. A third of sign-ups left this step having entered
                nothing (Oct 2026) when it opened with eight diet tiles and the
                button sat two screens down. Dietary needs are optional chips
                just above the button: they still save before step 2, which
                only offers foods that fit them. */}
            <p className="text-sm text-[var(--text-muted)]">
              About 30 seconds. We use this to size every plan and grocery list to you.
            </p>
            <TDEEForm
              defaultValues={tdeeDefaults}
              onboardingMode
              onSaved={onStep1Complete}
              beforeSubmit={
                <div>
                  <p className="mb-2 text-sm font-medium text-[var(--text-secondary)]">
                    Any dietary needs? <span className="font-normal text-[var(--text-muted)]">(optional)</span>
                  </p>
                  <DietaryPreferencesPicker initialSelected={dietary} compact />
                </div>
              }
            />
          </div>
        ) : null}

        {step === 2 && !canPlan ? (
          <TrialEndedStep native={native} pending={isPending} onFinish={finishWithoutPlan} />
        ) : null}

        {step === 2 && canPlan ? (
          <div className="space-y-5">
            {recipeCount > 0 ? (
              // Came back after their recipes were made, so the picks can't change them.
              <p className="text-sm text-[var(--text-muted)]">
                You have {recipeCount} recipe{recipeCount === 1 ? "" : "s"}. We’ll plan your week from{" "}
                {recipeCount === 1 ? "it" : "them"} and write your grocery list.
                {profile?.has_completed_onboarding ? " Meals you’ve already planned stay as they are." : ""}
              </p>
            ) : (
              <>
                <p className="text-sm text-[var(--text-muted)]">
                  Tap a few and we’ll plan your first week around them. Not fussy? Leave it blank for a mix.
                </p>
                <TastePicker groups={tasteGroups} selected={currentPicks} onChange={setPicks} disabled={isPending} />
              </>
            )}
            {/* Pinned: the choices run past the bottom of a phone screen, and the
                way on has to be in view without scrolling through them all. */}
            <div className="sticky bottom-0 -mx-6 space-y-2 border-t border-[var(--border-subtle)] bg-[var(--surface-card)] px-6 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
              <Button type="button" onClick={onPlanWeek} disabled={isPending} className={`${ds.primaryBtn} h-12 w-full`}>
                {busy === "week" ? "Planning your week…" : "Plan my week"}
              </Button>
              {busy === "week" ? (
                <p role="status" className={busyNoteClass}>
                  Making your recipes, planning your meals and writing your grocery list. About 15 seconds.
                </p>
              ) : (
                <p className="text-center text-xs text-[var(--text-muted)]">
                  You can swap any meal, and add your own recipes, once it’s planned.
                </p>
              )}
            </div>
          </div>
        ) : null}

        <div className="mt-8 flex items-center justify-between">
          <ProgressDots step={step} />
          {step === 2 ? (
            <button
              type="button"
              onClick={() => setStep(1)}
              disabled={isPending}
              className="text-sm font-medium text-[var(--brand-primary)]"
            >
              ← Back
            </button>
          ) : (
            <Link href="/sample-week" className="text-sm font-medium text-[var(--brand-primary)]">
              See a sample week
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
