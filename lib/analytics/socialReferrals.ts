import type { Crawler } from "@/lib/analytics/aiCrawlers";
import { hostOf, matchesHost } from "@/lib/analytics/aiReferrals";

/**
 * Recognises a person opening a BiteSync link from a social app: one shared
 * on Facebook, Instagram, Messenger or Threads, or on X, or an X ad. The
 * "preview" rows (aiCrawlers.ts) show a link was posted or sent; these show
 * someone actually opened it.
 *
 * Meta, either signal is enough:
 *  - the Referer is one of Meta's sites (m.facebook.com, l.instagram.com, …);
 *  - the link carries fbclid, which Meta adds to links people tap in its apps,
 *    even when the in-app browser sends no Referer.
 *
 * X (Dec 2026, when BiteSync started paying for X ads):
 *  - an ad click when the link carries twclid, which X adds to ad links, or
 *    utm_source x/twitter with a paid utm_medium (the ad's own link);
 *  - otherwise any visit whose Referer is X (links there go through t.co) or
 *    whose utm_source is x/twitter, such as a post.
 *
 * Product Hunt (launch on 5 Jan 2027): the Referer, or the ref=producthunt or
 * utm_source=producthunt it adds to a product's link, because many of its
 * visitors arrive from its app or email with no Referer.
 *
 * Only whether a click id is there is used: its value is never read or stored.
 * No cookie or pixel: this is BiteSync's own count of landing pages.
 */

export const PRODUCT_HUNT = "Product Hunt";

const APPS: { name: string; hosts: string[] }[] = [
  { name: "Instagram", hosts: ["instagram.com"] },
  { name: "Messenger", hosts: ["messenger.com"] },
  { name: "Threads", hosts: ["threads.net", "threads.com"] },
  { name: "Facebook", hosts: ["facebook.com", "fb.com", "fb.me"] },
  { name: PRODUCT_HUNT, hosts: ["producthunt.com"] },
  { name: "X", hosts: ["t.co", "x.com", "twitter.com"] },
];

/** fbclid with no Referer: Meta doesn't say which of its apps the tap came from. */
export const ANY_META_APP = "Facebook, Instagram or Messenger";
export const X_AD = "X ad";

const X_UTM_SOURCES = new Set(["x", "x.com", "twitter", "twitter.com"]);
const PAID_UTM_MEDIUMS = new Set(["paid", "cpc", "ppc", "ad", "ads", "paid_social", "paidsocial", "paid-social"]);

export function identifySocialReferral(referer: string | null | undefined, params: URLSearchParams): Crawler | null {
  const utmSource = params.get("utm_source")?.toLowerCase().trim() ?? "";
  const utmMedium = params.get("utm_medium")?.toLowerCase().trim() ?? "";
  // First: someone can open a Product Hunt link from X or Facebook, and the tag says which launch sent them.
  const tag = (params.get("ref")?.toLowerCase().trim() ?? "") || utmSource;
  if (/^product-?_?hunt(\.com)?$/.test(tag) || /^product-?_?hunt(\.com)?$/.test(utmSource)) {
    return { bot: PRODUCT_HUNT, kind: "social" };
  }
  const fromX = X_UTM_SOURCES.has(utmSource);
  if (params.has("twclid") || (fromX && PAID_UTM_MEDIUMS.has(utmMedium))) return { bot: X_AD, kind: "social" };

  const host = referer ? hostOf(referer) : null;
  if (host) {
    for (const app of APPS) {
      if (app.hosts.some((h) => matchesHost(host, h))) return { bot: app.name, kind: "social" };
    }
  }
  if (fromX) return { bot: "X", kind: "social" };
  return params.has("fbclid") ? { bot: ANY_META_APP, kind: "social" } : null;
}
