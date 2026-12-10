import { hostOf, identifyAiReferral, matchesHost } from "@/lib/analytics/aiReferrals";
import { identifySocialReferral } from "@/lib/analytics/socialReferrals";

const OWN_HOST = "bitesync.io";
const SEARCH_HOSTS = ["google.com", "google.co.uk", "bing.com", "duckduckgo.com", "search.yahoo.com", "ecosia.org"];

/**
 * Where a visitor came from, as a short slug for event props: "x_ad", "x",
 * "chatgpt", "search", "other" (some other site), "site" (a page of ours) or
 * "direct" (no referrer and no tag).
 *
 * Uses the same rules as the landing-page count in proxy.ts, so an "x_ad"
 * here is the same visitor the visits page counts as an "X ad".
 */
export function visitSourceSlug(referrer: string | null | undefined, params: URLSearchParams): string {
  const referral = identifyAiReferral(referrer, params.get("utm_source")) ?? identifySocialReferral(referrer, params);
  if (referral) return slug(referral.bot);
  const host = referrer ? hostOf(referrer) : null;
  if (!host) return "direct";
  if (matchesHost(host, OWN_HOST) || host === "localhost") return "site";
  if (SEARCH_HOSTS.some((h) => matchesHost(host, h))) return "search";
  return "other";
}

function slug(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 30);
}

let landingSource: string | null = null;

/**
 * The source of the page this visit started on, worked out once and kept in
 * memory only (nothing stored on the device). Moving from the homepage to
 * /signup is an in-app navigation, so the value set on the landing page is
 * still here when the sign-up page asks. A full reload starts again.
 */
export function visitSource(): string {
  if (typeof window === "undefined") return "direct";
  landingSource ??= visitSourceSlug(document.referrer, new URLSearchParams(window.location.search));
  return landingSource;
}
