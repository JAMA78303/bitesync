import { chargedTodayNote, proBenefits, trialEndLabel, yearlySavingPercent } from "@/lib/billing/upgradeCopy";
import { TRACKED_MICROS } from "@/lib/photoMeal/totals";
import { DINNER_REMINDER_HOUR } from "@/lib/native/dinnerReminders";
import {
  PRO_ANNUAL_AMOUNT,
  PRO_ANNUAL_PRICE,
  PRO_ANNUAL_SAVING_PERCENT,
  PRO_MONTHLY_AMOUNT,
  PRO_MONTHLY_PRICE,
} from "@/lib/stripe/pricing";

function equal(actual: unknown, expected: unknown, message: string): void {
  if (actual !== expected) throw new Error(`${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

// The saving is real, and never rounded up.
equal(yearlySavingPercent(6.99, 59.99), 28, "App Store prices");
equal(yearlySavingPercent(PRO_MONTHLY_AMOUNT, PRO_ANNUAL_AMOUNT), 29, "website prices");
equal(PRO_ANNUAL_SAVING_PERCENT, 29, "the website's badge");
equal(yearlySavingPercent(5, 60), null, "no saving");
equal(yearlySavingPercent(5, 70), null, "yearly dearer");
equal(yearlySavingPercent(null, 59.99), null, "monthly missing");
equal(yearlySavingPercent(6.99, undefined), null, "yearly missing");
equal(yearlySavingPercent(Number.NaN, 59.99), null, "unreadable price");
equal(PRO_MONTHLY_PRICE, `£${PRO_MONTHLY_AMOUNT}`, "monthly label matches the amount");
equal(PRO_ANNUAL_PRICE, `£${PRO_ANNUAL_AMOUNT}`, "yearly label matches the amount");

// Local times, so these hold in any time zone.
const now = new Date(2026, 11, 26, 9, 0);
equal(trialEndLabel(new Date(2026, 11, 26, 14, 5).toISOString(), now), "today at 14:05", "ends today");
equal(trialEndLabel(new Date(2026, 11, 27, 8, 30).toISOString(), now), "tomorrow at 08:30", "ends tomorrow");
equal(trialEndLabel(new Date(2026, 11, 31, 14, 5).toISOString(), now), "Thursday 31 December", "ends later");
equal(trialEndLabel(new Date(2027, 0, 1, 7, 0).toISOString(), new Date(2026, 11, 31, 23, 0)), "tomorrow at 07:00", "over new year");
equal(trialEndLabel(new Date(2026, 11, 26, 8, 59).toISOString(), now), null, "already over");
equal(trialEndLabel(null, now), null, "no trial");
equal(trialEndLabel("nonsense", now), null, "unreadable date");

equal(
  chargedTodayNote(new Date(2026, 11, 31, 14, 5).toISOString(), "£59.99", now),
  "Your free trial runs until Thursday 31 December. Subscribe now and you'll be charged £59.99 today.",
  "mid-trial note",
);
equal(
  chargedTodayNote(null, "£6.99", now),
  "Subscribe now and you'll be charged £6.99 today. Your free trial ends when you do.",
  "still says it's today without a date",
);

// The claims match the product.
for (const where of ["app", "web"] as const) {
  const text = proBenefits(where).join("\n");
  equal(text.includes(`${TRACKED_MICROS.length} vitamins and minerals`), true, `${where}: number of vitamins and minerals`);
  equal(text.includes(`${DINNER_REMINDER_HOUR - 12}pm reminder`), true, `${where}: reminder time`);
}
equal(proBenefits("web").some((b) => b.includes("in the iPhone app")), true, "the website says where the reminder is");

console.log("upgradeCopy: all checks passed");
