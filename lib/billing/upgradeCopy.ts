/**
 * The words and sums the upgrade screens share: the iPhone paywall
 * (components/settings/NativePaywall.tsx) and the website's billing page
 * (components/settings/BillingClient.tsx). Pure, so upgradeCopy.test.ts can
 * check them without a browser.
 */

/**
 * What Pro gives someone, in their terms rather than ours. Targets, macros and
 * plan history are on every plan, so they aren't sold here. The dinner reminder
 * only exists in the iPhone app, so the website says so.
 */
export function proBenefits(where: "app" | "web"): string[] {
  return [
    "Every week planned to your calories and protein",
    "One grocery list, minus what's in your cupboard",
    where === "app" ? "A 5pm reminder of what's for dinner" : "A 5pm reminder of what's for dinner, in the iPhone app",
    "A weekly check of 12 vitamins and minerals",
    "As many recipes as you like",
  ];
}

/**
 * How much less a year costs than twelve months, as a whole percent. Rounded
 * down, so the screen never claims more than the buyer saves. Null when there's
 * no real saving to show, or a price is missing.
 */
export function yearlySavingPercent(monthly: number | null | undefined, yearly: number | null | undefined): number | null {
  if (!monthly || !yearly || !Number.isFinite(monthly) || !Number.isFinite(yearly)) return null;
  const saving = Math.floor((1 - yearly / (monthly * 12)) * 100);
  return saving >= 1 ? saving : null;
}

function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/**
 * When the trial ends, to follow "until": "today at 14:05", "tomorrow at
 * 14:05" or "Thursday 31 December", in the device's time zone. Client-side
 * only: the server's time zone could name a different day.
 */
export function trialEndLabel(trialEndsAt: string | null, now: Date): string | null {
  if (!trialEndsAt) return null;
  const end = new Date(trialEndsAt);
  if (Number.isNaN(end.getTime()) || end <= now) return null;
  const time = end.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (sameDay(end, now)) return `today at ${time}`;
  if (sameDay(end, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))) return `tomorrow at ${time}`;
  return end.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
}

/**
 * Apple charges as soon as someone subscribes, even with trial days left, so
 * the iPhone paywall says it right above the button.
 */
export function chargedTodayNote(trialEndsAt: string | null, price: string, now: Date): string {
  const until = trialEndLabel(trialEndsAt, now);
  const charge = `Subscribe now and you'll be charged ${price} today.`;
  return until ? `Your free trial runs until ${until}. ${charge}` : `${charge} Your free trial ends when you do.`;
}
