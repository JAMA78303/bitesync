import { groceryWeekToOpen, groceryWeeks } from "@/lib/grocery/whichWeek";

function assertEqual(actual: unknown, expected: unknown, msg: string): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(`${msg}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

const day = (d: number) => new Date(2027, 0, d, 12); // 4 January 2027 is a Monday
const both = { thisWeekHasList: true, nextWeekHasList: true };

for (const d of [4, 5, 6]) assertEqual(groceryWeekToOpen({ now: day(d), ...both }), "this", `January ${d}: still shopping for this week`);
for (const d of [7, 8, 9, 10]) assertEqual(groceryWeekToOpen({ now: day(d), ...both }), "next", `January ${d}: next week's list first`);
for (const d of [4, 9]) {
  assertEqual(groceryWeekToOpen({ now: day(d), thisWeekHasList: true, nextWeekHasList: false }), "this", "no list for next week yet");
  assertEqual(groceryWeekToOpen({ now: day(d), thisWeekHasList: false, nextWeekHasList: true }), "next", "the only list there is");
  assertEqual(groceryWeekToOpen({ now: day(d), thisWeekHasList: false, nextWeekHasList: false }), "this", "no lists at all");
}
assertEqual(groceryWeeks(day(10)), { thisWeek: "2027-01-04", nextWeek: "2027-01-11" }, "Sunday belongs to the week that began on Monday");
assertEqual(groceryWeeks(new Date(2026, 11, 31, 12)), { thisWeek: "2026-12-28", nextWeek: "2027-01-04" }, "across the new year");

console.log("whichWeek tests passed");
