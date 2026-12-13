import { Capacitor, registerPlugin } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { trackReviewPromptRequested } from "@/lib/analytics/events";
import { isNativeApp } from "@/lib/native/bridge";
import { parseReviewPromptState, recordVisitAndDecide } from "@/lib/native/reviewPromptRule";
import { toLocalISO } from "@/lib/utils/dates";

/**
 * Apple's own "Enjoying BiteSync?" rating prompt (SKStoreReviewController),
 * through the ReviewPrompt plugin in ios/App/App/ReviewPromptPlugin.swift.
 *
 * iOS decides whether the prompt actually appears (at most three times a year,
 * never in TestFlight builds), and doesn't say whether it did. Builds from
 * before the plugin don't have it, so this does nothing there.
 */
type ReviewPromptPlugin = {
  requestReview(): Promise<void>;
};

const ReviewPrompt = registerPlugin<ReviewPromptPlugin>("ReviewPrompt");

const STATE_KEY = "review-prompt";

/** Call when Today opens with meals planned. Asks when reviewPromptRule says so. */
export async function noteVisitAndMaybeAskForReview(): Promise<void> {
  if (!isNativeApp() || !Capacitor.isPluginAvailable("ReviewPrompt")) return;
  const { value } = await Preferences.get({ key: STATE_KEY });
  const { state, ask, daysUsed } = recordVisitAndDecide(parseReviewPromptState(value), toLocalISO(new Date()));
  // Saved first, so a failure below can't lead to asking again tomorrow.
  await Preferences.set({ key: STATE_KEY, value: JSON.stringify(state) });
  if (!ask) return;
  await ReviewPrompt.requestReview();
  trackReviewPromptRequested(daysUsed);
}
