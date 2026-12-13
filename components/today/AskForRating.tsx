"use client";

import { useEffect } from "react";
import { noteVisitAndMaybeAskForReview } from "@/lib/native/reviewPrompt";

/**
 * Shows nothing. In the iPhone app, it notes a visit to Today with meals
 * planned and, on the third different day, asks iOS for its rating prompt
 * (lib/native/reviewPromptRule.ts). The short wait lets the page settle first,
 * so the prompt doesn't land on a half-drawn screen.
 */
export function AskForRating() {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      noteVisitAndMaybeAskForReview().catch(() => {
        // A rating prompt is never worth an error on screen.
      });
    }, 2500);
    return () => window.clearTimeout(timer);
  }, []);
  return null;
}
