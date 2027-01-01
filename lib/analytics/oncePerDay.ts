import { toLocalISO } from "@/lib/utils/dates";

/**
 * Views are recorded once a day each, not on every render: what matters is
 * whether someone came back that day, and a page that refreshes itself after
 * every change would otherwise fill the table.
 *
 * One localStorage entry holds the day and what has been sent on it, so it
 * starts again each morning instead of growing.
 */
const KEY = "bitesync.views-sent";

type Store = Pick<Storage, "getItem" | "setItem">;

/**
 * True the first time `view` is seen on the device's own calendar day. Also
 * true when storage is blocked or unreadable: counting a view twice is better
 * than losing it, and the reports count people per day, not rows.
 */
export function firstViewToday(view: string, now: Date, store: Store | null): boolean {
  const day = toLocalISO(now);
  if (!store) return true;
  try {
    const saved = JSON.parse(store.getItem(KEY) ?? "null") as { day?: unknown; views?: unknown } | null;
    const views = saved?.day === day && Array.isArray(saved.views) ? (saved.views as unknown[]) : [];
    if (views.includes(view)) return false;
    store.setItem(KEY, JSON.stringify({ day, views: [...views, view] }));
  } catch {
    // Private mode, full storage or a damaged entry.
  }
  return true;
}
