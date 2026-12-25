import { addDays, toLocalISO } from "@/lib/utils/dates";

/**
 * The iPhone app's dinner reminder: tonight's meal by name, and what to move
 * from the freezer for tomorrow. The phone holds these in advance
 * (lib/native/reminders.ts), so they're re-planned whenever the app opens or a
 * meal changes. Pure, so it can be tested without a phone.
 */

/**
 * How many evenings ahead are scheduled. iOS keeps at most 64 pending
 * notifications per app, and fasting mode can use 28 of them. It also means
 * someone who stops opening the app stops hearing from us after two weeks.
 */
export const DINNER_REMINDER_DAYS = 14;
/** Early enough to change your mind or stop at a shop, in the phone's own time zone. */
export const DINNER_REMINDER_HOUR = 17;

export type UpcomingDinner = {
  /** The day it's planned for, YYYY-MM-DD. */
  date: string;
  /** Null when the recipe has been archived, as its page no longer opens. */
  recipeId: string | null;
  name: string;
  /** Meat or fish in it that people often keep frozen, e.g. "salmon". */
  defrost: string | null;
};

export type DinnerReminder = { date: string; at: Date; title: string; body: string; url: string };

/** iPhones cut a notification's title off at about this many characters; the text under it wraps. */
const TITLE_MAX = 32;

/** The meal in the title when it fits, otherwise at the start of the text so it's never cut short. */
function nameTheMeal(when: "Tonight" | "Tomorrow", name: string, text: string): { title: string; body: string } {
  const title = `${when}: ${name}`;
  return title.length <= TITLE_MAX ? { title, body: text } : { title: `${when}’s dinner`, body: `${name}. ${text}` };
}

/** One reminder per evening with something to say; none for an evening with nothing planned. */
export function dinnerReminders(
  now: Date,
  dinners: UpcomingDinner[],
  days = DINNER_REMINDER_DAYS,
): DinnerReminder[] {
  const byDate = new Map(dinners.map((d) => [d.date, d]));
  const out: DinnerReminder[] = [];
  for (let i = 0; i < days; i += 1) {
    const day = addDays(now, i);
    const at = new Date(day);
    at.setHours(DINNER_REMINDER_HOUR, 0, 0, 0);
    // The phone would deliver a time that has passed straight away.
    if (at.getTime() <= now.getTime()) continue;

    const date = toLocalISO(day);
    const tonight = byDate.get(date);
    const tomorrow = byDate.get(toLocalISO(addDays(day, 1)));
    if (tonight) {
      const tip = tomorrow?.defrost
        ? ` Tomorrow needs ${tomorrow.defrost}: if yours is frozen, move it to the fridge tonight.`
        : "";
      out.push({
        date,
        at,
        ...nameTheMeal("Tonight", tonight.name, `${tonight.recipeId ? "Tap for the recipe." : "Tap to see today’s meals."}${tip}`),
        url: tonight.recipeId ? `/recipes/${tonight.recipeId}` : "/today",
      });
    } else if (tomorrow?.defrost) {
      out.push({
        date,
        at,
        ...nameTheMeal("Tomorrow", tomorrow.name, `If your ${tomorrow.defrost} is frozen, move it to the fridge tonight.`),
        url: tomorrow.recipeId ? `/recipes/${tomorrow.recipeId}` : "/planner",
      });
    }
  }
  return out;
}

// Already cooked or from a tin, or only named after the animal: nothing to defrost.
const NOT_FROM_THE_FREEZER =
  /\b(tinned|canned|cooked|smoked|cured|stock|broth|bouillon|gravy|sauce|paste|powder|cubes?|seasoning|spice|fat|dripping|lard|oil|crisps?|crackers?|tomato(es)?|vegan|vegetarian|veggie|meat[- ]free|plant[- ]based|soya?|tofu)\b/i;

// Tuna is left out: it's nearly always a tin. First match in this order wins.
const FREEZER_FOODS: [RegExp, string][] = [
  [/\bchicken\b/i, "chicken"],
  [/\bturkey\b/i, "turkey"],
  [/\bsalmon\b/i, "salmon"],
  [/\bcod\b/i, "cod"],
  [/\bhaddock\b/i, "haddock"],
  [/\bsea ?bass\b/i, "sea bass"],
  [/\btrout\b/i, "trout"],
  [/\bprawns?\b/i, "prawns"],
  [/\bshrimps?\b/i, "shrimp"],
  [/\bbeef\b|\bsteak\b/i, "beef"],
  [/\blamb\b/i, "lamb"],
  [/\bpork\b/i, "pork"],
  [/\bvenison\b/i, "venison"],
  [/\bduck\b/i, "duck"],
];

/** The meat or fish to get out of the freezer for these ingredients, or null. */
export function freezerFood(ingredientNames: string[]): string | null {
  const raw = ingredientNames.filter((n) => !NOT_FROM_THE_FREEZER.test(n));
  for (const [pattern, label] of FREEZER_FOODS) {
    if (raw.some((n) => pattern.test(n))) return label;
  }
  return null;
}

/**
 * What this phone is set to. dinnerReminder is null until they've been asked:
 * people who turned on the Sunday reminder before this one existed get the
 * offer, and people who've said no don't get it again.
 */
export type NativeReminderPrefs = { weeklyPlanReminder: boolean; dinnerReminder: boolean | null };

/** Reads the saved choice. The dinner reminder replaced the evening "check tomorrow's plan" one, so that choice carries over. */
export function parseNativeReminderPrefs(value: string | null | undefined): NativeReminderPrefs | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(value) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      weeklyPlanReminder: parsed.weeklyPlanReminder === true,
      dinnerReminder:
        typeof parsed.dinnerReminder === "boolean"
          ? parsed.dinnerReminder
          : parsed.dailyLogReminder === true
            ? true
            : null,
    };
  } catch {
    return null;
  }
}
