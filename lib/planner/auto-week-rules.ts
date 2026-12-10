import { addDays, getMonday, toLocalISO } from "@/lib/utils/dates";

/**
 * Week 2 fills itself. Every Friday (app/api/cron/auto-plan-week) next week is
 * planned for people on a trial or Pro whose next week is still empty, so they
 * come back to a planned week and a grocery list rather than a blank page.
 *
 * Until Dec 2026 every filled week was made by onboarding: nobody had planned
 * a new week themselves since 27 Sep, and the one-tap card on Today only helps
 * people who come back to see it. The trial also ends on day 8, right when
 * week 2 would be planned, so the job plans it while the trial still can.
 *
 * The week is saved straight into the planner with a "Planned for you" note
 * (James, 9 Dec 2026: not a preview that needs a tap to keep, which brings
 * back the step nobody was taking). Swap, "Don't suggest this again" and
 * "Clear this week" handle meals people don't want.
 */

export type AutoWeekSkip = "no-access" | "setup" | "planned" | "cleared" | "no-recipes";

export type AutoWeekResult =
  | { status: "planned"; weekStart: string; ai: boolean }
  | { status: "skipped"; reason: AutoWeekSkip }
  | { status: "error"; error: string };

/** Monday of the week after the one containing `now`, whatever day the job runs. */
export function nextWeekStart(now: Date): string {
  return toLocalISO(addDays(getMonday(now), 7));
}

/**
 * Whether someone's account can have a week planned for them: a trial or Pro
 * (auto-filling a week is a Pro feature, and an ended trial can't plan), and
 * setup finished, so their targets and starter recipes exist.
 */
export function autoWeekAccountSkip(input: {
  hasPro: boolean;
  canPlan: boolean;
  finishedSetup: boolean;
}): AutoWeekSkip | null {
  if (!input.hasPro || !input.canPlan) return "no-access";
  if (!input.finishedSetup) return "setup";
  return null;
}

/**
 * Whether to plan next week, given the planner's state:
 * - a week that already has meals is never touched;
 * - someone who cleared the last week planned for them doesn't want this,
 *   so they aren't sent another until they plan a week themselves.
 */
export function autoWeekPlannerSkip(input: {
  nextWeekHasMeals: boolean;
  lastAutoWeekCleared: boolean;
}): AutoWeekSkip | null {
  if (input.nextWeekHasMeals) return "planned";
  if (input.lastAutoWeekCleared) return "cleared";
  return null;
}

export function finishedSetup(profile: { first_run_completed?: boolean | null; has_completed_onboarding?: boolean | null } | null): boolean {
  return Boolean(profile?.first_run_completed || profile?.has_completed_onboarding);
}
