import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import { ds } from "@/lib/ui/classes";

type Props = {
  mealPlanId: string;
  /** Monday of the week shown, YYYY-MM-DD. */
  weekStart: string;
  /** From Thursday the first full plan is next week. */
  isNextWeek: boolean;
  /** The days left in this week were filled too. */
  restOfWeekPlanned: boolean;
  /** They skipped setup before and already had this week, so its meals were left alone. */
  weekKept: boolean;
  /** First day with meals, when days of this week had already gone. Null for a whole week. */
  startsOn: string | null;
  calorieTarget: number | null;
  proteinTarget: number | null;
};

/** Top of the planner straight after setup: the week is done, and what to do with it. */
export function FirstWeekReadyNote({
  mealPlanId,
  weekStart,
  isNextWeek,
  restOfWeekPlanned,
  weekKept,
  startsOn,
  calorieTarget,
  proteinTarget,
}: Props) {
  const monday = new Date(`${weekStart}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
  const sizedTo =
    calorieTarget && proteinTarget
      ? `Sized to your ${calorieTarget.toLocaleString("en-GB")} kcal and ${proteinTarget} g of protein a day.`
      : "Sized to a typical day. Add your targets in Goals to fit it to you.";

  return (
    <section aria-labelledby="first-week-title" className={`${ds.card} p-4`}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-brand-subtle)]">
          <CalendarCheck className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="first-week-title" className="text-base font-bold text-[var(--text-primary)]">
            {weekKept ? "You’re all set up" : isNextWeek ? `Your week from Monday ${monday} is planned` : "Your week is planned"}
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {weekKept
              ? "We kept the meals you already had. To fit them to your targets, generate the week again."
              : `${sizedTo} Don’t fancy a meal? Swap it.`}
            {startsOn && !weekKept ? ` It starts on ${startsOn}.` : ""}
            {isNextWeek && restOfWeekPlanned ? " The days left in this week are planned too." : ""}
          </p>
        </div>
      </div>
      <Link
        href={`/grocery?week=${weekStart}&plan=${mealPlanId}&ready=1`}
        className={`${ds.primaryBtn} mt-3 w-full`}
      >
        See my grocery list
      </Link>
    </section>
  );
}
