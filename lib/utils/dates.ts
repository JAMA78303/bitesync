export function getMonday(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Monday of the planner week for `week` (YYYY-MM-DD), or of the week containing
 * `now`, at midday. The planner page builds these Dates on the server (UTC) and
 * hands them to the browser. At midnight UTC a visitor in the Americas saw
 * Sunday's date: the week label and day numbers were a day early, "next week"
 * landed back on the same week and "previous" skipped one. Midday keeps the
 * calendar date the same anywhere from UTC−11 to UTC+11.
 */
export function plannerWeekStart(week?: string | null, now: Date = new Date()): Date {
  const parsed = week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? new Date(`${week}T00:00:00`) : null;
  const monday = getMonday(parsed && !Number.isNaN(parsed.getTime()) ? parsed : now);
  monday.setHours(12, 0, 0, 0);
  return monday;
}

/**
 * The days of a week that haven't passed yet, Monday 0 to Sunday 6, today
 * included. All seven for a week still to come, and for one already over:
 * someone planning that is filling in the past on purpose.
 */
export function daysLeftInWeek(weekStartISO: string, today: Date): number[] {
  const all = [0, 1, 2, 3, 4, 5, 6];
  if (weekStartISO !== toLocalISO(getMonday(today))) return all;
  const weekday = (today.getDay() + 6) % 7;
  return all.slice(weekday);
}

export function toLocalISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** Ordinal suffix for a day-of-month (1st, 2nd, 3rd, 11th …). */
export function ordinalSuffix(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return "th";
  const mod10 = day % 10;
  if (mod10 === 1) return "st";
  if (mod10 === 2) return "nd";
  if (mod10 === 3) return "rd";
  return "th";
}

/** Day number with ordinal suffix, e.g. "1st", "22nd". */
export function formatDayWithOrdinal(day: number): string {
  return `${day}${ordinalSuffix(day)}`;
}

type WeekdayStyle = "long" | "short" | "narrow";

/** Weekday name + ordinal day, e.g. "Monday 1st" or "Mon 1st". */
export function formatWeekdayWithOrdinal(date: Date, weekday: WeekdayStyle = "long"): string {
  const weekdayLabel = date.toLocaleDateString("en-GB", { weekday });
  return `${weekdayLabel} ${formatDayWithOrdinal(date.getDate())}`;
}

/** Date with ordinal day + month, e.g. "1st Jan". */
export function formatDayMonthOrdinal(date: Date): string {
  const month = date.toLocaleDateString("en-GB", { month: "short" });
  return `${formatDayWithOrdinal(date.getDate())} ${month}`;
}

/** Full date label for headers, e.g. "Tuesday 3rd June". */
export function formatLongDateWithOrdinal(date: Date): string {
  const weekday = date.toLocaleDateString("en-GB", { weekday: "long" });
  const month = date.toLocaleDateString("en-GB", { month: "long" });
  return `${weekday} ${formatDayWithOrdinal(date.getDate())} ${month}`;
}

export function formatWeekLabel(monday: Date): string {
  const sunday = addDays(monday, 6);
  return `${formatDayMonthOrdinal(monday)} – ${formatDayMonthOrdinal(sunday)}, ${sunday.getFullYear()}`;
}

/** Where a week sits against today's, as recorded with week_viewed and grocery_viewed. */
export function weekRelation(weekStartISO: string, now: Date = new Date()): "past" | "this" | "next" | "later" {
  const thisMonday = getMonday(now);
  if (weekStartISO < toLocalISO(thisMonday)) return "past";
  if (weekStartISO === toLocalISO(thisMonday)) return "this";
  return weekStartISO === toLocalISO(addDays(thisMonday, 7)) ? "next" : "later";
}

export function isCurrentWeek(monday: Date): boolean {
  return toLocalISO(monday) === toLocalISO(getMonday(new Date()));
}
