import { addDays, getMonday, toLocalISO } from "@/lib/utils/dates";

/** Thursday: from here setup, the Friday job and the weekend shop are all about next week. */
const NEXT_WEEK_FROM = 3;

/**
 * Which week's list the Grocery tab opens on when the link doesn't say.
 *
 * It always opened this week, so anyone who joined from Thursday, when setup
 * makes next week the main plan, landed on a list for the last few days of
 * this one. Next week's list now comes first from Thursday, and earlier if
 * this week has none.
 */
export function groceryWeekToOpen(input: { now: Date; thisWeekHasList: boolean; nextWeekHasList: boolean }): "this" | "next" {
  if (!input.nextWeekHasList) return "this";
  if (!input.thisWeekHasList) return "next";
  const weekday = (input.now.getDay() + 6) % 7; // Monday 0
  return weekday >= NEXT_WEEK_FROM ? "next" : "this";
}

/** The Mondays of this week and the next, YYYY-MM-DD. */
export function groceryWeeks(now: Date): { thisWeek: string; nextWeek: string } {
  const monday = getMonday(now);
  return { thisWeek: toLocalISO(monday), nextWeek: toLocalISO(addDays(monday, 7)) };
}
