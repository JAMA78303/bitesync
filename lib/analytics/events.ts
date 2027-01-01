"use client";

import type { AppEventName, AppEventProps } from "@/lib/analytics/appEvents";
import { firstViewToday } from "@/lib/analytics/oncePerDay";

/**
 * Product events, stored in our own app_events table through /api/events and
 * shown at /admin/events.
 *
 * These used to go to Vercel Analytics with track(), but Vercel only records
 * custom events on its paid plans, so on the free plan every one of them was
 * dropped. Page views still go to Vercel (the <Analytics /> in app/layout.tsx).
 *
 * keepalive lets an event fired just before a navigation (an upgrade click, a
 * finished first run) still arrive. Failures are ignored: analytics must never
 * break or slow the screen that sent it.
 */
export function sendAppEvent(name: AppEventName, props: AppEventProps = {}): void {
  if (typeof window === "undefined") return;
  try {
    void fetch("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, props }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Old browsers without keepalive, or a blocked request: drop the event.
  }
}

/** localStorage, or null where the browser blocks it (reading it can throw). */
function localStore(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * For "seen" events: sent the first time a day that `view` (a plan, a recipe)
 * is opened on this device. Only the name and props leave the device.
 */
export function sendViewOncePerDay(name: AppEventName, view: string, props: AppEventProps = {}): void {
  if (typeof window === "undefined") return;
  const key = [name, view, ...Object.values(props)].join(":");
  if (firstViewToday(key, new Date(), localStore())) sendAppEvent(name, props);
}

export type MealChange = "swap" | "dont_suggest" | "undo" | "remove" | "add_recipe" | "quick_add" | "clear_week";

/** A planned meal changed on the planner. Re-planning a whole week is week_generated. */
export function trackMealChanged(kind: MealChange) {
  sendAppEvent("meal_changed", { kind });
}

/** Today: a meal ticked as eaten, skipped, put back to planned, or replaced by something else. */
export function trackMealStatusSet(status: "eaten" | "skipped" | "planned" | "replaced") {
  sendAppEvent("meal_status_set", { status });
}

/** The first item ticked on a list each day: someone is shopping from it. */
export function trackGroceryTicked(list: string) {
  sendViewOncePerDay("grocery_ticked", list);
}

export function trackGroceryShared(method: "sheet" | "copy") {
  sendAppEvent("grocery_shared", { method });
}

/**
 * Homepage to account. X ads brought 24 visitors on their first evening and
 * nobody signed up, but nothing said whether they tapped "Plan my week" and
 * gave up on the form, or never tapped at all. source is where the visit
 * started (lib/analytics/visitSource.ts), e.g. "x_ad".
 */
export function trackHomeCtaClicked(cta: string, source: string) {
  sendAppEvent("home_cta_clicked", { cta, source });
}

/** A button in an article or recipe: the box near the top, the bar that follows, or the one at the end. */
export function trackArticleCtaClicked(props: {
  cta: "signup" | "app_store";
  place: "box" | "bar" | "end";
  article: string;
  source: string;
}) {
  sendAppEvent("article_cta_clicked", props);
}

export function trackSignupViewed(state: "form" | "error", source: string) {
  sendAppEvent("signup_viewed", { state, source });
}

export function trackSignupSubmitted(source: string) {
  sendAppEvent("signup_submitted", { source });
}

/** "Rate BiteSync" tapped in the iPhone app (it opens the App Store's review screen). */
export function trackRateAppOpened(placement: "settings") {
  sendAppEvent("rate_app_opened", { placement });
}

/**
 * Apple's rating prompt was requested in the iPhone app. iOS decides whether it
 * appears, so this counts requests, not prompts seen.
 */
export function trackReviewPromptRequested(daysUsed: number) {
  sendAppEvent("review_prompt_requested", { days_used: daysUsed });
}

/** picks: how many foods and dishes they tapped on "What do you like eating?". */
export function trackFirstRunCompleted(picks: number) {
  sendAppEvent("first_run_completed", { picks });
}

export function trackWeekGenerated(source: "ai" | "heuristic", where: "setup" | "planner") {
  sendAppEvent("week_generated", { source, where });
}

export function trackFirstRunSkipped(step: number) {
  sendAppEvent("first_run_skipped", { step: String(step) });
}

/**
 * Fired once per step shown. Completed and skipped were already tracked, but
 * nothing recorded which step a user was looking at when they closed the tab —
 * so a 47% bounce on /onboarding could not be attributed to any screen. The
 * gap between step 1 views and step 2 views is the number that matters.
 */
export function trackFirstRunStepViewed(step: number) {
  sendAppEvent("first_run_step_viewed", { step: String(step) });
}

/** Coming back each week: the reminder offer, add to home screen, one-tap planning. */
export function trackReminderOffer(placement: "welcome" | "today" | "planner", outcome: "on" | "not_now" | "failed") {
  sendAppEvent("reminder_offer", { placement, outcome });
}

/** A reminder tapped in the iPhone app: whether the dinner one brings people back. */
export function trackReminderOpened(kind: string) {
  sendAppEvent("reminder_opened", { kind });
}

export function trackInstallOffer(placement: "welcome" | "today" | "planner", outcome: string) {
  sendAppEvent("install_offer", { placement, outcome });
}

export function trackUpcomingWeekPlanned(trigger: "card" | "reminder") {
  sendAppEvent("upcoming_week_planned", { trigger });
}

/** A week the Friday job planned, seen on the planner or on Today (lib/planner/auto-week.ts). */
export function trackAutoWeekViewed(where: "planner" | "today") {
  sendAppEvent("auto_week_viewed", { where });
}

/** "Looks good" on a week the Friday job planned (components/planner/AutoPlannedWeekNote). */
export function trackAutoWeekKept() {
  sendAppEvent("auto_week_kept");
}

/**
 * The 7-day trial (lib/billing/access.ts). Who started one, and where people
 * saw and pressed an upgrade prompt. Trial-to-paid itself comes from Stripe.
 */
export function trackTrialStarted(source: "signup" | "legacy_opt_in") {
  sendAppEvent("trial_started", { source });
}

export function trackUpgradePrompt(placement: string, action: "viewed" | "clicked") {
  sendAppEvent("upgrade_prompt", { placement, action });
}
