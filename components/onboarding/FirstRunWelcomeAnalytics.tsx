"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { trackFirstRunCompleted, trackWeekGenerated } from "@/lib/analytics/events";

/** Fires funnel events on the planner after setup sends someone there (?welcome=1). */
export function FirstRunWelcomeAnalytics() {
  const searchParams = useSearchParams();
  const fired = useRef(false);

  useEffect(() => {
    if (fired.current) return;
    if (searchParams.get("welcome") !== "1") return;
    fired.current = true;
    trackFirstRunCompleted(Number(searchParams.get("picks")) || 0);
    // kept: they already had a week, so none was made.
    if (searchParams.get("kept") !== "1") trackWeekGenerated("heuristic", "setup");
  }, [searchParams]);

  return null;
}
