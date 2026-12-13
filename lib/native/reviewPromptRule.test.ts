import {
  EMPTY_REVIEW_PROMPT_STATE,
  parseReviewPromptState,
  recordVisitAndDecide,
  type ReviewPromptState,
} from "@/lib/native/reviewPromptRule";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function visit(state: ReviewPromptState, day: string) {
  return recordVisitAndDecide(state, day);
}

// First and second days: no prompt.
let s = EMPTY_REVIEW_PROMPT_STATE;
let r = visit(s, "2026-12-14");
assert(!r.ask && r.daysUsed === 1, "day 1: no prompt");
s = r.state;
r = visit(s, "2026-12-14");
assert(!r.ask && r.daysUsed === 1, "the same day twice counts once");
s = r.state;
r = visit(s, "2026-12-16");
assert(!r.ask && r.daysUsed === 2, "day 2: no prompt");
s = r.state;

// Third different day: ask, and remember it.
r = visit(s, "2026-12-20");
assert(r.ask && r.daysUsed === 3, "day 3: prompt");
assert(r.state.lastAsked === "2026-12-20", "the ask is recorded");
s = r.state;

// Later the same day and the next days: not again.
assert(!visit(s, "2026-12-20").ask, "not twice on the same day");
s = visit(s, "2026-12-21").state;
s = visit(s, "2026-12-22").state;
r = visit(s, "2026-12-23");
assert(!r.ask && r.daysUsed === 3, "three more days, but under 120 days: no prompt");
s = r.state;

// 120 days on, with three days of use since the last ask: ask again.
r = visit(s, "2027-04-19"); // 120 days after 20 Dec
assert(r.ask, "120 days and 3+ days of use since the last ask: prompt again");

// 120 days on but only one day of use since the last ask: wait.
const quiet = visit({ days: ["2026-12-14", "2026-12-16", "2026-12-20"], lastAsked: "2026-12-20" }, "2027-05-01");
assert(!quiet.ask && quiet.daysUsed === 1, "a long gap alone isn't enough");

// Stored state that can't be read starts again rather than failing.
assert(parseReviewPromptState("not json").days.length === 0, "bad JSON: empty");
assert(parseReviewPromptState(null).lastAsked === null, "nothing stored: empty");
const parsed = parseReviewPromptState(JSON.stringify({ days: ["2026-12-16", "bad", "2026-12-14", "2026-12-16"], lastAsked: 5 }));
assert(parsed.days.join() === "2026-12-14,2026-12-16" && parsed.lastAsked === null, "bad entries dropped, days sorted and unique");

// Only the last ten days are kept.
let long = EMPTY_REVIEW_PROMPT_STATE;
for (let d = 1; d <= 15; d++) long = visit(long, `2027-01-${String(d).padStart(2, "0")}`).state;
assert(long.days.length === 10 && long.days[0] === "2027-01-06", "keeps the most recent ten days");

console.log("reviewPromptRule: all checks passed");
