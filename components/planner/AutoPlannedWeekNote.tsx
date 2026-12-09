"use client";

import { useEffect, useState, useTransition } from "react";
import { Sparkles } from "lucide-react";
import { keepAutoPlannedWeek } from "@/app/(app)/planner/auto-week-actions";
import { ClearWeekButton } from "@/components/planner/ClearWeekButton";
import { trackAutoWeekKept, trackAutoWeekViewed } from "@/lib/analytics/events";
import { ds } from "@/lib/ui/classes";

type Props = {
  mealPlanId: string;
  /** Monday of the week shown, YYYY-MM-DD. */
  weekStart: string;
};

/**
 * Above a week the Friday job planned (lib/planner/auto-week.ts) until it's
 * kept or cleared: says the week was planned for them, and how to change it.
 * Swap and "Don't suggest this again" are on each meal.
 */
export function AutoPlannedWeekNote({ mealPlanId, weekStart }: Props) {
  const [kept, setKept] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    trackAutoWeekViewed("planner");
  }, [mealPlanId]);

  const monday = new Date(`${weekStart}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long" });

  function keep() {
    setError(null);
    startTransition(async () => {
      const result = await keepAutoPlannedWeek(mealPlanId);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      trackAutoWeekKept();
      setKept(true);
    });
  }

  if (kept) return null;

  return (
    <section aria-labelledby="auto-week-title" className={`${ds.card} p-4`}>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-brand-subtle)]">
          <Sparkles className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <span className={ds.sectionKicker}>PLANNED FOR YOU</span>
          <h2 id="auto-week-title" className="text-base font-bold text-[var(--text-primary)]">
            We planned the week of {monday}
          </h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            From your recipes, sized to your targets, with the grocery list made. Swap any meal you don’t fancy, or
            clear the week to plan it yourself.
          </p>
        </div>
      </div>
      {error ? <p className={`mt-3 text-sm ${ds.errorText}`}>{error}</p> : null}
      <div className="mt-3 flex items-center gap-2">
        <button type="button" onClick={keep} disabled={isPending} className={`${ds.primaryBtn} flex-1 disabled:opacity-70`}>
          {isPending ? "Saving…" : "Looks good"}
        </button>
        <ClearWeekButton mealPlanId={mealPlanId} />
      </div>
    </section>
  );
}
