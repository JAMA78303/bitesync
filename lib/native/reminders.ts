import { LocalNotifications, type LocalNotificationSchema } from "@capacitor/local-notifications";
import { Preferences } from "@capacitor/preferences";
import { getPlannedWeekStarts, getUpcomingDinners } from "@/app/(app)/planner/upcoming-actions";
import { getFastingReminders } from "@/app/(app)/settings/fasting/actions";
import { trackReminderOpened } from "@/lib/analytics/events";
import { FASTING_REMINDER_DAYS } from "@/lib/fasting/reminderTimes";
import { NATIVE_WEEKLY_BODY, REMINDER_PAYLOADS, TEST_REMINDER_PAYLOAD } from "@/lib/push/reminderPayloads";
import { isNativeApp, OFFLINE_GROCERY_KEY } from "@/lib/native/bridge";
import {
  DINNER_REMINDER_DAYS,
  dinnerReminders,
  parseNativeReminderPrefs,
  type NativeReminderPrefs,
} from "@/lib/native/dinnerReminders";
import { signOutOfPurchases } from "@/lib/native/purchases";
import { upcomingWeekStarts, WEEKLY_REMINDER_WEEKS, weeklyReminderTimes } from "@/lib/native/reminderSchedule";
import { toLocalISO } from "@/lib/utils/dates";

/**
 * Reminders in the iPhone app. The app can't receive the site's web push, so
 * it schedules its own on the phone: the Sunday one to plan an empty week
 * (lib/native/reminderSchedule.ts) and the 5pm one naming tonight's dinner
 * (lib/native/dinnerReminders.ts). They're re-planned when the app opens or
 * comes back to the front, and after a plan changes in the app
 * (refreshNativeReminders), which is how a swapped dinner gets its new name.
 * Client-side only.
 */

const PREFS_KEY = "reminders";
// Fixed ids, so re-planning replaces our reminders instead of stacking them.
const WEEKLY_IDS = Array.from({ length: WEEKLY_REMINDER_WEEKS }, (_, i) => 1001 + i); // one per Sunday
// The evening "check tomorrow's plan" reminder the dinner one replaced. Never
// scheduled now, only cancelled on phones that still hold it.
const OLD_DAILY_ID = 2001;
const DINNER_IDS = Array.from({ length: DINNER_REMINDER_DAYS }, (_, i) => 2101 + i); // one per evening
const TEST_ID = 2999;
// Ramadan and other fasting days (lib/fasting/reminderTimes.ts): suhoor and
// "plan tomorrow's iftar", at most one of each a day for two weeks. With the
// four Sundays and two weeks of dinners that's 46 of iOS's 64 pending notifications.
const SUHOOR_IDS = Array.from({ length: FASTING_REMINDER_DAYS }, (_, i) => 3001 + i);
const IFTAR_PLAN_IDS = Array.from({ length: FASTING_REMINDER_DAYS }, (_, i) => 3101 + i);
const FASTING_IDS = [...SUHOOR_IDS, ...IFTAR_PLAN_IDS];
const GENERAL_IDS = [...WEEKLY_IDS, OLD_DAILY_ID, ...DINNER_IDS];

export const NOTIFICATIONS_BLOCKED_MESSAGE =
  "Notifications are off for BiteSync. Turn them on in your iPhone's Settings → BiteSync → Notifications.";
const PLAN_CHECK_FAILED_MESSAGE = "Couldn't check your meal plan. Please try again.";

// Every change to the schedule runs one after another. Otherwise a slow sync
// that started before "Turn off" could finish after it and bring reminders back.
let queue: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => {});
  return run;
}

/** Null until reminders are first turned on in the app. */
export async function getNativeReminderPrefs(): Promise<NativeReminderPrefs | null> {
  const { value } = await Preferences.get({ key: PREFS_KEY });
  return parseNativeReminderPrefs(value);
}

/** Whether the phone lets BiteSync notify; "prompt" means it hasn't asked yet. */
export async function nativeNotificationPermission(): Promise<"granted" | "denied" | "prompt"> {
  const { display } = await LocalNotifications.checkPermissions();
  if (display === "granted") return "granted";
  if (display === "denied") return "denied";
  return "prompt";
}

/**
 * Turning on fasting reminders in Settings → Ramadan & fasting: asks the
 * phone once if it hasn't been asked. They follow the fasting settings, not
 * the Sunday/dinner reminder switches.
 */
export async function ensureNativeNotificationPermission(): Promise<boolean> {
  if (!isNativeApp()) return false;
  const current = await nativeNotificationPermission();
  if (current !== "prompt") return current === "granted";
  const { display } = await LocalNotifications.requestPermissions();
  return display === "granted";
}

/** Asks the phone for permission, then saves the choice and schedules. Throws if notifications are blocked. */
export async function turnOnNativeReminders(prefs: NativeReminderPrefs): Promise<void> {
  const { display } = await LocalNotifications.requestPermissions();
  if (display !== "granted") throw new Error(NOTIFICATIONS_BLOCKED_MESSAGE);
  await saveNativeReminderPrefs(prefs);
}

/**
 * Saves the choice and re-plans. If the schedule can't be fully updated, the
 * previous choice is put back and this throws, so the screen never shows a
 * setting the phone isn't following.
 */
export function saveNativeReminderPrefs(prefs: NativeReminderPrefs): Promise<void> {
  return oneAtATime(async () => {
    const previous = await Preferences.get({ key: PREFS_KEY });
    await Preferences.set({ key: PREFS_KEY, value: JSON.stringify(prefs) });
    try {
      await plan(new Date());
    } catch (err) {
      if (previous.value) await Preferences.set({ key: PREFS_KEY, value: previous.value });
      else await Preferences.remove({ key: PREFS_KEY });
      await plan(new Date()).catch(() => {});
      throw err;
    }
  });
}

export function turnOffNativeReminders(): Promise<void> {
  return oneAtATime(async () => {
    await Preferences.remove({ key: PREFS_KEY });
    await cancelReminders();
  });
}

/** Re-plans from the saved choice. Rejects if the meal plan couldn't be checked. */
export function syncNativeReminders(now = new Date()): Promise<void> {
  if (!isNativeApp()) return Promise.resolve();
  return oneAtATime(() => plan(now));
}

/** After a plan changes in the app: re-plan in the background, ignoring failures. */
export function refreshNativeReminders(): void {
  syncNativeReminders().catch(() => {
    // Offline or signed out: the next open or resume tries again.
  });
}

/**
 * Signing out or deleting the account: stop this phone's reminders and forget
 * the saved grocery list, so the next person to use the phone doesn't get them.
 */
export async function clearNativeAccountData(): Promise<void> {
  if (!isNativeApp()) return;
  await Promise.allSettled([
    turnOffNativeReminders().then(() => oneAtATime(() => cancelReminders(FASTING_IDS))),
    Preferences.remove({ key: OFFLINE_GROCERY_KEY }),
    LocalNotifications.removeAllDeliveredNotifications(),
    signOutOfPurchases(),
  ]);
}

/** Cancels the given reminders; by default the Sunday and dinner ones. */
async function cancelReminders(ids: number[] = GENERAL_IDS): Promise<void> {
  const ours = new Set(ids);
  const { notifications } = await LocalNotifications.getPending();
  const pending = notifications.filter((n) => ours.has(n.id));
  if (pending.length) await LocalNotifications.cancel({ notifications: pending.map((n) => ({ id: n.id })) });
}

/**
 * A Sunday reminder before each of the next few weeks that is still empty, and
 * tonight's dinner for each evening that has one. Once the account can't plan
 * (a trial that ended without paying) there are no Sunday reminders, since
 * planning needs Pro; dinners already planned still get theirs. If either
 * can't be fetched, the reminders of that kind already scheduled are kept, the
 * other is still updated, and this rejects so a caller can say so.
 *
 * Fasting reminders (suhoor, "plan tomorrow's iftar") follow the fasting
 * settings instead of the switch above, so they're planned even when the
 * Sunday and dinner ones are off. If they can't be fetched, the ones already
 * scheduled are kept, quietly: the next open tries again.
 */
async function plan(now: Date): Promise<void> {
  const prefs = await getNativeReminderPrefs();
  if ((await nativeNotificationPermission()) !== "granted") {
    await cancelReminders([...GENERAL_IDS, ...FASTING_IDS]);
    return;
  }

  const notifications: LocalNotificationSchema[] = [];
  let weeklyFailed = false;
  let dinnersFailed = false;

  if (prefs?.weeklyPlanReminder) {
    const weeks = upcomingWeekStarts(now);
    const result = await getPlannedWeekStarts(weeks);
    if ("error" in result) {
      weeklyFailed = true;
    } else if ("canPlan" in result && result.canPlan === false) {
      // Nothing to schedule: the cancel below removes any Sunday reminders left.
    } else {
      const planned = new Set(result.planned);
      const { title, url } = REMINDER_PAYLOADS.weekly;
      const until = "planUntil" in result && result.planUntil ? Date.parse(result.planUntil) : Infinity;
      // Copy that stays true if the week gets planned elsewhere before Sunday.
      weeklyReminderTimes(
        now,
        weeks.filter((w) => !planned.has(w)),
      )
        .filter(({ at }) => at.getTime() < until)
        .forEach(({ at }, i) => {
          notifications.push({
            id: WEEKLY_IDS[i]!,
            title,
            body: NATIVE_WEEKLY_BODY,
            schedule: { at, allowWhileIdle: true },
            extra: { url, kind: "weekly" },
          });
        });
    }
  }

  if (prefs?.dinnerReminder) {
    const result = await getUpcomingDinners(toLocalISO(now));
    if ("error" in result) {
      dinnersFailed = true;
    } else {
      dinnerReminders(now, result.dinners).forEach(({ at, title, body, url }, i) => {
        notifications.push({
          id: DINNER_IDS[i]!,
          title,
          body,
          schedule: { at, allowWhileIdle: true },
          extra: { url, kind: "dinner" },
        });
      });
    }
  }

  const fasting = await fastingNotifications();
  if (fasting) notifications.push(...fasting);

  const keep = new Set([
    ...(weeklyFailed ? WEEKLY_IDS : []),
    ...(dinnersFailed ? DINNER_IDS : []),
    ...(fasting ? [] : FASTING_IDS),
  ]);
  await cancelReminders([...GENERAL_IDS, ...FASTING_IDS].filter((id) => !keep.has(id)));
  if (notifications.length) await LocalNotifications.schedule({ notifications });
  if (weeklyFailed || dinnersFailed) throw new Error(PLAN_CHECK_FAILED_MESSAGE);
}

/** The next two weeks of fasting reminders, or null if they couldn't be fetched. */
async function fastingNotifications(): Promise<LocalNotificationSchema[] | null> {
  let result: Awaited<ReturnType<typeof getFastingReminders>>;
  try {
    result = await getFastingReminders();
  } catch {
    return null;
  }
  if ("error" in result) return null;
  let suhoor = 0;
  let iftarPlan = 0;
  return result.reminders.flatMap((r) => {
    const id = r.kind === "suhoor" ? SUHOOR_IDS[suhoor++] : IFTAR_PLAN_IDS[iftarPlan++];
    if (id == null) return [];
    return [{ id, title: r.title, body: r.body, schedule: { at: new Date(r.at), allowWhileIdle: true }, extra: { url: r.url, kind: r.kind } }];
  });
}

/** The "Send test" button: a reminder five seconds from now. */
export async function sendTestNativeReminder(): Promise<void> {
  const { title, body, url } = TEST_REMINDER_PAYLOAD;
  await LocalNotifications.schedule({
    notifications: [{ id: TEST_ID, title, body, schedule: { at: new Date(Date.now() + 5000) }, extra: { url, kind: "test" } }],
  });
}

/**
 * Opens the page a reminder points to when it's tapped. The phone holds the
 * tap until this listener is added, so it also works when the tap launched
 * the app. Returns a function that removes the listener.
 */
export function listenForReminderTaps(): () => void {
  const handle = LocalNotifications.addListener("localNotificationActionPerformed", ({ notification }) => {
    const url: unknown = notification.extra?.url;
    const kind: unknown = notification.extra?.kind;
    trackReminderOpened(typeof kind === "string" ? kind : "unknown");
    if (typeof url === "string" && url.startsWith("/") && !url.startsWith("//")) {
      window.location.assign(url);
    }
  });
  return () => {
    void handle.then((h) => h.remove());
  };
}
