import assert from "node:assert/strict";
import { addDays, daysLeftInWeek, plannerWeekStart, toLocalISO, weekRelation } from "./dates";
import { formatGrocerySubtitle } from "./grocery-display";

// The planner page runs on the server (UTC) and the arrows run in the browser.
// Build the week on "the server", then read it back as each browser would.
// Node applies a TZ change at runtime.
const zones = ["Europe/London", "America/New_York", "America/Los_Angeles", "Pacific/Honolulu", "Asia/Kolkata", "Australia/Sydney"];

for (const zone of zones) {
  process.env.TZ = "UTC";
  const week = plannerWeekStart("2026-10-21"); // a Wednesday: snaps to Monday 19th
  process.env.TZ = zone;
  assert.equal(toLocalISO(week), "2026-10-19", `${zone}: shows the right Monday`);
  assert.equal(toLocalISO(addDays(week, 7)), "2026-10-26", `${zone}: next week`);
  assert.equal(toLocalISO(addDays(week, -7)), "2026-10-12", `${zone}: previous week`);
  assert.equal(toLocalISO(addDays(week, 6)), "2026-10-25", `${zone}: Sunday's date`);
}

// No week in the URL, or a malformed one: the week containing today.
process.env.TZ = "UTC";
assert.equal(toLocalISO(plannerWeekStart(undefined, new Date("2026-10-18T13:00:00Z"))), "2026-10-12");
assert.equal(toLocalISO(plannerWeekStart("not-a-date", new Date("2026-10-18T13:00:00Z"))), "2026-10-12");

// Where a viewed week sits against today's, for the visit events.
const sunday = new Date("2026-10-18T13:00:00Z");
assert.equal(weekRelation("2026-10-05", sunday), "past");
assert.equal(weekRelation("2026-10-12", sunday), "this", "Sunday still belongs to the week that began on Monday");
assert.equal(weekRelation("2026-10-19", sunday), "next");
assert.equal(weekRelation("2026-10-26", sunday), "later");

// Days that have passed get no meals and no shopping. Today always counts.
const on = (day: string) => new Date(`${day}T12:00:00`);
assert.deepEqual(daysLeftInWeek("2027-01-04", on("2027-01-04")), [0, 1, 2, 3, 4, 5, 6], "Monday: the whole week");
assert.deepEqual(daysLeftInWeek("2027-01-04", on("2027-01-05")), [1, 2, 3, 4, 5, 6], "Tuesday: Monday has gone");
assert.deepEqual(daysLeftInWeek("2027-01-04", on("2027-01-10")), [6], "Sunday: only today");
assert.deepEqual(daysLeftInWeek("2027-01-11", on("2027-01-10")), [0, 1, 2, 3, 4, 5, 6], "next week: all of it");
assert.deepEqual(daysLeftInWeek("2026-12-28", on("2027-01-10")), [0, 1, 2, 3, 4, 5, 6], "a past week, planned on purpose: all of it");
assert.deepEqual(daysLeftInWeek("2026-12-28", on("2027-01-01")), [4, 5, 6], "across the new year");

// The list's heading says which days it's for, short enough for a phone.
const jan4 = on("2027-01-04");
assert.match(formatGrocerySubtitle(jan4, [1, 2, 3, 4, 5, 6]), /^Tue to Sun · /);
assert.match(formatGrocerySubtitle(jan4, [5, 6]), /^Sat, Sun · /);
assert.match(formatGrocerySubtitle(jan4, [0, 2, 4]), /^Mon, Wed, Fri · /);
assert.match(formatGrocerySubtitle(jan4, [6]), /^Sunday only · /);
assert.doesNotMatch(formatGrocerySubtitle(jan4, null), /·/);

console.log("plannerWeek tests passed");
