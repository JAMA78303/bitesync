"use client";

import { useEffect } from "react";
import { sendViewOncePerDay } from "@/lib/analytics/events";

/**
 * Records that someone used BiteSync today, whichever screen they landed on.
 *
 * Also when the page comes back to the front: the iPhone app and an open tab
 * stay loaded for days, so mounting alone would miss every return after the
 * first. userId only keeps two accounts on one device apart.
 */
export function TrackAppOpened({ userId }: { userId: string }) {
  useEffect(() => {
    const record = () => {
      if (document.visibilityState === "visible") sendViewOncePerDay("app_opened", userId);
    };
    record();
    document.addEventListener("visibilitychange", record);
    return () => document.removeEventListener("visibilitychange", record);
  }, [userId]);
  return null;
}
