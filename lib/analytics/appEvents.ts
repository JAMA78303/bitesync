/**
 * The product events BiteSync records in its own app_events table
 * (sql/2026-11-16_app_events.sql). Shared by the browser helpers in
 * events.ts and the /api/events route, so a name that isn't listed here is
 * dropped on both sides rather than stored.
 */
export const APP_EVENT_NAMES = [
  // Homepage to sign-up (no account yet, so no user id)
  "home_cta_clicked",
  // An article's buttons: props.cta (signup, app_store), place (box, bar, end),
  // article and source
  "article_cta_clicked",
  "signup_viewed",
  "signup_submitted",
  // Coming back (lib/analytics/weekTwo.ts). Each is sent once a day at most.
  // app_opened: any signed-in screen. week_viewed: props.where (planner, today),
  // week (past, this, next, later) and planned (it has meals).
  "app_opened",
  "week_viewed",
  "grocery_viewed",
  "recipe_viewed",
  // Using the plan. meal_changed: props.kind. meal_status_set: props.status.
  "meal_changed",
  "meal_status_set",
  "grocery_ticked",
  "grocery_shared",
  // First run and weekly planning. week_generated: props.source (ai, heuristic)
  // and where (setup, planner)
  "first_run_step_viewed",
  "first_run_completed",
  "first_run_skipped",
  "week_generated",
  "upcoming_week_planned",
  // Week 2 fills itself (lib/planner/auto-week.ts): planned by the Friday job,
  // its "Planned for you" note seen (props.where: planner or today), and kept
  // with "Looks good". Cleared weeks show in meal_plans (no meals left).
  "week_auto_planned",
  "auto_week_viewed",
  "auto_week_kept",
  "reminder_offer",
  // A reminder tapped on the iPhone (props.kind: dinner, weekly, suhoor…)
  "reminder_opened",
  "install_offer",
  // Trial and upgrades
  "trial_started",
  "upgrade_prompt",
  "paywall_viewed",
  "purchase_started",
  "purchase_completed",
  "purchase_restored",
  // App Store: the Settings row, and Apple's rating prompt requested from
  // Today (lib/native/reviewPrompt.ts; iOS may not show it)
  "rate_app_opened",
  "review_prompt_requested",
  // Email confirmation: props.method "code" (typed) or "link" (tapped)
  "email_confirmed",
  // Snap a meal
  "photo_log_started",
  "photo_log_result",
  "photo_log_edited",
  "photo_log_saved",
  "photo_log_abandoned",
] as const;

export type AppEventName = (typeof APP_EVENT_NAMES)[number];

export type AppEventProps = Record<string, string | number | boolean | null>;

const NAMES = new Set<string>(APP_EVENT_NAMES);

export function isAppEventName(name: unknown): name is AppEventName {
  return typeof name === "string" && NAMES.has(name);
}

const MAX_PROPS = 8;
const MAX_KEY = 40;
const MAX_STRING = 80;

/**
 * Keep properties small and flat: at most 8, short keys, short strings,
 * finite numbers. Anything else is dropped rather than stored, so a caller
 * that passes the wrong thing can't fill the table.
 */
export function sanitizeEventProps(input: unknown): AppEventProps {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const out: AppEventProps = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (Object.keys(out).length >= MAX_PROPS) break;
    if (!/^[a-z0-9_]{1,40}$/.test(key) || key.length > MAX_KEY) continue;
    if (typeof value === "string") out[key] = value.slice(0, MAX_STRING);
    else if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
    else if (typeof value === "boolean" || value === null) out[key] = value;
  }
  return out;
}
