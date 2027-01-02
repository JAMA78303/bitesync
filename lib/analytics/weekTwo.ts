/**
 * BiteSync's success number: people who open a planned week in their second
 * week. Worked out from app_opened and week_viewed (lib/analytics/events.ts).
 *
 * The second week is days 7 to 13 after someone's first successful plan, so
 * everyone gets the same window whatever weekday they planned. Nobody counts
 * until they have had a plan to come back to.
 *
 * Pure, so it can be tested and so the counting script can use the same rule.
 * Callers leave out founder, test and review accounts before calling.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
export const WEEK_TWO_START_DAY = 7;
export const WEEK_TWO_END_DAY = 14;

export type WeekTwoEvent = {
  name: string;
  user_id: string | null;
  created_at: string;
  props: Record<string, unknown> | null;
};

export type WeekTwoResult = {
  /** People with a plan, whose whole second week was recorded. */
  finished: number;
  /** Of those: opened the app at all in their second week. */
  cameBack: number;
  /** Of those: opened a week with meals in it, on the planner or Today. */
  openedPlannedWeek: number;
  /** In their second week now, so not counted yet. */
  inProgress: number;
  /** Their second week began before visits were recorded, so it can't be known. */
  tooEarly: number;
};

/** What plan_runs stores for a week that was planned, by AI or the standard planner. */
const PLANNED = new Set(["claude", "heuristic"]);

/**
 * Day zero for each person: when they first had a plan they'd asked for, in
 * setup or on the planner. Opening the planner makes an empty week, so a week's
 * own date is only used when it has meals and no planning run, as when meals
 * were added by hand. Weeks the Friday job planned never count.
 */
export function firstPlanDates(
  plans: { id: string; user_id: string; created_at: string; auto_planned_at: string | null }[],
  runs: { meal_plan_id: string | null; outcome: string; created_at: string }[],
  plansWithMeals: ReadonlySet<string>,
): Map<string, string> {
  const planned = new Map<string, string>();
  for (const run of runs) {
    if (!run.meal_plan_id || !PLANNED.has(run.outcome)) continue;
    const earlier = planned.get(run.meal_plan_id);
    if (!earlier || Date.parse(run.created_at) < Date.parse(earlier)) planned.set(run.meal_plan_id, run.created_at);
  }
  const first = new Map<string, string>();
  for (const plan of plans) {
    if (plan.auto_planned_at) continue;
    const at = planned.get(plan.id) ?? (plansWithMeals.has(plan.id) ? plan.created_at : null);
    const earlier = first.get(plan.user_id);
    if (at && (!earlier || Date.parse(at) < Date.parse(earlier))) first.set(plan.user_id, at);
  }
  return first;
}

export function weekTwoReturn(
  people: { id: string; firstPlanAt: string | null }[],
  events: WeekTwoEvent[],
  now: Date,
): WeekTwoResult {
  // Recording started with the first visit ever stored. Anyone whose second
  // week began before that would look as if they never came back.
  const visits = events.filter((e) => e.name === "app_opened" || e.name === "week_viewed");
  const recordingSince = visits.reduce((min, e) => Math.min(min, Date.parse(e.created_at)), Infinity);

  const result: WeekTwoResult = { finished: 0, cameBack: 0, openedPlannedWeek: 0, inProgress: 0, tooEarly: 0 };
  for (const person of people) {
    if (!person.firstPlanAt) continue;
    const dayZero = Date.parse(person.firstPlanAt);
    const start = dayZero + WEEK_TWO_START_DAY * DAY_MS;
    const end = dayZero + WEEK_TWO_END_DAY * DAY_MS;
    if (now.getTime() < start) continue;
    if (start < recordingSince) {
      result.tooEarly++;
      continue;
    }
    if (now.getTime() < end) {
      result.inProgress++;
      continue;
    }
    result.finished++;
    const inWindow = visits.filter((e) => {
      const at = Date.parse(e.created_at);
      return e.user_id === person.id && at >= start && at < end;
    });
    if (inWindow.length) result.cameBack++;
    if (inWindow.some((e) => e.name === "week_viewed" && e.props?.planned === true)) result.openedPlannedWeek++;
  }
  return result;
}
