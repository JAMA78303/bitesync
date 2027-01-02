import { firstPlanDates, weekTwoReturn, type WeekTwoEvent } from "@/lib/analytics/weekTwo";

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
const person = (id: string, day: number | null) => ({ id, firstPlanAt: day === null ? null : at(day) });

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
  "people still in the window, unrecorded, or without a plan are kept out of the rate",
);

assertEqual(
  weekTwoReturn([person("a", -20)], [], now),
  { finished: 0, cameBack: 0, openedPlannedWeek: 0, inProgress: 0, tooEarly: 1 },
  "before anything is recorded, nobody counts as lost",
);

// The Friday job planning a week isn't a visit: only the person opening it is.
assertEqual(
  weekTwoReturn([person("a", 1)], [start, ev("a", "week_auto_planned", at(9)), ev("a", "week_generated", at(9))], now),
  { finished: 1, cameBack: 0, openedPlannedWeek: 0, inProgress: 0, tooEarly: 0 },
  "an automatic plan is never a return",
);

// Day zero.
const plan = (id: string, user_id: string, day: number, auto = false) => ({ id, user_id, created_at: at(day), auto_planned_at: auto ? at(day) : null });
const run = (meal_plan_id: string, outcome: string, day: number) => ({ meal_plan_id, outcome, created_at: at(day) });
assertEqual(
  [
    ...firstPlanDates(
      [
        plan("p1", "opened early", 1), // an empty week, planned two days later
        plan("p2", "failed first", 1),
        plan("p3", "by hand", 4),
        plan("p4", "never planned", 2),
        plan("p5", "automatic only", 2, true),
        plan("p6", "two weeks", 9),
        plan("p7", "two weeks", 5),
        plan("p8", "cleared it", 1),
      ],
      [
        run("p1", "heuristic", 3),
        run("p2", "error", 1),
        run("p2", "claude", 2),
        run("p2", "claude", 6), // planned again: the first one counts
        run("p4", "running", 2),
        run("p5", "heuristic", 2),
        run("p8", "heuristic", 1),
      ],
      new Set(["p1", "p2", "p3", "p5", "p6", "p7"]),
    ),
  ],
  [["opened early", at(3)], ["failed first", at(2)], ["by hand", at(4)], ["two weeks", at(5)], ["cleared it", at(1)]],
  "day zero is the first plan that worked and that the person asked for",
);

console.log("weekTwo tests passed");
