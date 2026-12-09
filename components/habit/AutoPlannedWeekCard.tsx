"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import { trackAutoWeekViewed } from "@/lib/analytics/events";
import { ds } from "@/lib/ui/classes";

type Props = {
  /** Monday of the planned week, YYYY-MM-DD. */
  weekStart: string;
  isNextWeek: boolean;
};

/**
 * On Today while a week the Friday job planned (lib/planner/auto-week.ts)
 * hasn't been kept or cleared: where the one-tap "plan next week" card would
 * be, since that week isn't empty any more.
 */
export function AutoPlannedWeekCard({ weekStart, isNextWeek }: Props) {
  useEffect(() => {
    trackAutoWeekViewed("today");
  }, [weekStart]);

  const monday = new Date(`${weekStart}T12:00:00`).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  return (
    <article className={`${ds.card} mb-4 p-5`}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-brand-subtle)]">
          <Sparkles className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <span className={ds.sectionKicker}>PLANNED FOR YOU</span>
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            {isNextWeek ? "Next week is planned" : "This week is planned"}
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            We planned the week starting {monday} from your recipes, sized to your targets, and made the grocery list.
          </p>
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <Link href={`/planner?week=${weekStart}`} className={`${ds.primaryBtn} flex-1 text-center`}>
          See the week
        </Link>
        <Link href={`/grocery?week=${weekStart}`} className={`${ds.secondaryBtn} flex-1 text-center`}>
          Grocery list
        </Link>
      </div>
    </article>
  );
}
