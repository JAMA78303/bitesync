import { weekTwoReturn, type WeekTwoEvent } from "@/lib/analytics/weekTwo";

function assertEqual(actual: unknown, expected: unknown, msg: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`);
}

const DAY = 24 * 60 * 60 * 1000;
const at = (day: number, hours = 0) => new Date(Date.UTC(2027, 0, 1) + day * DAY + hours * 3600_000).toISOString();
const ev = (user_id: string | null, name: string, created_at: string, props: Record<string, unknown> = {}): WeekTwoEvent => ({
  user_id,
  name,
  created_at,
  props,
});
const person = (id: string, day: number | null) => ({ id, confirmedAt: day === null ? null : at(day) });

// Recording starts on day 0 with someone else's visit.
const start = ev(null, "app_opened", at(0));
const now = new Date(at(30));

assertEqual(
  weekTwoReturn(
    [person("a", 1), person("b", 1), person("c", 1), person("d", 1), person("e", 1)],
    [
      start,
      ev("a", "week_viewed", at(8), { planned: true }), // exactly day 7
      ev("b", "app_opened", at(10)), // came back, never opened the week
      ev("b", "week_viewed", at(10), { planned: false }), // an empty week isn't a planned one
      ev("c", "week_viewed", at(7, 23), { planned: true }), // still week one
      ev("d", "week_viewed", at(15), { planned: true }), // day 14: too late
      ev("e", "signup_viewed", at(9)), // not a visit
    ],
    now,
  ),
  { finished: 5, cameBack: 2, openedPlannedWeek: 1, inProgress: 0, tooEarly: 0 },
  "only days 7 to 13 count, and only weeks with meals",
);

assertEqual(
  weekTwoReturn([person("a", 1)], [start, ev("a", "app_opened", at(8)), ev("a", "app_opened", at(9)), ev("a", "week_viewed", at(9), { planned: true }), ev("a", "week_viewed", at(10), { planned: true })], now),
  { finished: 1, cameBack: 1, openedPlannedWeek: 1, inProgress: 0, tooEarly: 0 },
  "one person is counted once, however often they visit",
);

assertEqual(
  weekTwoReturn([person("old", -20), person("mid", 20), person("new", 28), person("never", null)], [start], now),
  { finished: 0, cameBack: 0, openedPlannedWeek: 0, inProgress: 1, tooEarly: 1 },
  "unfinished, unrecorded and unconfirmed people are kept out of the rate",
);

assertEqual(
  weekTwoReturn([person("a", -20)], [], now),
  { finished: 0, cameBack: 0, openedPlannedWeek: 0, inProgress: 0, tooEarly: 1 },
  "before anything is recorded, nobody counts as lost",
);

console.log("weekTwo tests passed");
