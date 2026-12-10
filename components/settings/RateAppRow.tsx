"use client";

import { Star } from "lucide-react";
import { RowIcon } from "@/components/ui/RowIcon";
import { trackRateAppOpened } from "@/lib/analytics/events";
import { APP_STORE_REVIEW_URL } from "@/lib/appStore";
import { ds } from "@/lib/ui/classes";

/**
 * "Rate BiteSync" in Settings, shown only in the iPhone app (the page checks).
 * Opens the App Store's review screen. No reward is offered and it doesn't ask
 * for a particular score: App Store Review Guidelines 3.2.2 and 5.6.1.
 */
export function RateAppRow() {
  return (
    <a
      href={APP_STORE_REVIEW_URL}
      onClick={() => trackRateAppOpened("settings")}
      className={`${ds.card} flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--surface-muted)]`}
    >
      <RowIcon Icon={Star} />
      <span className="flex-1">
        <span className="block text-sm font-semibold text-[var(--text-primary)]">Rate BiteSync</span>
        <span className="text-xs text-[var(--text-muted)]">Leave a rating on the App Store</span>
      </span>
      {/* Same chevron as the other Settings rows. */}
      <svg className="h-4 w-4 text-[var(--text-muted)]" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
      </svg>
    </a>
  );
}
