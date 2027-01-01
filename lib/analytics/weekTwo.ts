/**
 * BiteSync's success number: people who open a planned week in their second
 * week. Worked out from app_opened and week_viewed (lib/analytics/events.ts).
 *
 * The second week is days 7 to 13 after someone confirms their email, so
 * everyone gets the same window whatever weekday they joined. It starts as the
 * 7-day trial ends.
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
  /** Confirmed people whose whole second week was recorded. */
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

export function weekTwoReturn(
  people: { id: string; confirmedAt: string | null }[],
  events: WeekTwoEvent[],
  now: Date,
): WeekTwoResult {
  // Recording started with the first visit ever stored. Anyone whose second
  // week began before that would look as if they never came back.
  const visits = events.filter((e) => e.name === "app_opened" || e.name === "week_viewed");
  const recordingSince = visits.reduce((min, e) => Math.min(min, Date.parse(e.created_at)), Infinity);

  const result: WeekTwoResult = { finished: 0, cameBack: 0, openedPlannedWeek: 0, inProgress: 0, tooEarly: 0 };
  for (const person of people) {
    if (!person.confirmedAt) continue;
    const confirmed = Date.parse(person.confirmedAt);
    const start = confirmed + WEEK_TWO_START_DAY * DAY_MS;
    const end = confirmed + WEEK_TWO_END_DAY * DAY_MS;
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
