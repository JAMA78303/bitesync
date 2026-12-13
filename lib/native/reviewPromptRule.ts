/**
 * When the iPhone app asks Apple to show its rating prompt (lib/native/reviewPrompt.ts).
 *
 * Apple's advice: ask once someone has got something out of the app, not on
 * first launch and not in the middle of a task. So the app asks on the Today
 * page, with meals planned for today, on the third different day the person
 * has opened it there, and after that no more than once every 120 days.
 * iOS adds its own limit (at most three prompts a year) and may show nothing.
 *
 * Kept free of Capacitor so it can be tested on its own.
 */

/** The third different day on Today with meals planned. */
export const DAYS_BEFORE_ASKING = 3;
/** Wait at least this long before asking again. */
export const DAYS_BETWEEN_ASKS = 120;
/** Only the most recent days are kept; DAYS_BEFORE_ASKING is all that's needed. */
const DAYS_KEPT = 10;

export type ReviewPromptState = {
  /** Local dates (YYYY-MM-DD) Today was opened with meals planned, oldest first. */
  days: string[];
  /** Local date the prompt was last requested. */
  lastAsked: string | null;
};

export const EMPTY_REVIEW_PROMPT_STATE: ReviewPromptState = { days: [], lastAsked: null };

/** Reads what Preferences stored; anything unreadable starts again from empty. */
export function parseReviewPromptState(raw: string | null | undefined): ReviewPromptState {
  if (!raw) return EMPTY_REVIEW_PROMPT_STATE;
  try {
    const value = JSON.parse(raw) as Partial<ReviewPromptState>;
    const days = Array.isArray(value.days) ? value.days.filter(isISODate) : [];
    const lastAsked = isISODate(value.lastAsked) ? value.lastAsked : null;
    return { days: [...new Set(days)].sort().slice(-DAYS_KEPT), lastAsked };
  } catch {
    return EMPTY_REVIEW_PROMPT_STATE;
  }
}

/**
 * Records today's visit and says whether to ask now. The returned state is the
 * one to save, whether or not the prompt is shown.
 */
export function recordVisitAndDecide(
  state: ReviewPromptState,
  today: string,
): { state: ReviewPromptState; ask: boolean; daysUsed: number } {
  const days = [...new Set([...state.days, today])].sort().slice(-DAYS_KEPT);
  const sinceLastAsk = state.lastAsked ? daysBetween(state.lastAsked, today) : Infinity;
  // Count only days since the last ask, so after a prompt it takes another
  // three days of use (as well as 120 days) before the next one.
  const daysUsed = state.lastAsked ? days.filter((d) => d > state.lastAsked!).length : days.length;
  const ask = daysUsed >= DAYS_BEFORE_ASKING && sinceLastAsk >= DAYS_BETWEEN_ASKS;
  return { state: { days, lastAsked: ask ? today : state.lastAsked }, ask, daysUsed };
}

function isISODate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function daysBetween(fromISO: string, toISO: string): number {
  const from = Date.UTC(+fromISO.slice(0, 4), +fromISO.slice(5, 7) - 1, +fromISO.slice(8, 10));
  const to = Date.UTC(+toISO.slice(0, 4), +toISO.slice(5, 7) - 1, +toISO.slice(8, 10));
  return Math.round((to - from) / 86_400_000);
}
