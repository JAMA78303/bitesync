import assert from "node:assert/strict";
import { ANY_META_APP, PRODUCT_HUNT, X_AD, identifySocialReferral } from "./socialReferrals";

const cases: Array<[string | null, string, string | null]> = [
  // [Referer, query string, expected app]
  ["https://m.facebook.com/", "", "Facebook"],
  ["https://l.facebook.com/l.php?u=x", "", "Facebook"],
  ["https://www.facebook.com/groups/123", "fbclid=abc", "Facebook"],
  ["https://lm.facebook.com/", "", "Facebook"],
  ["https://l.instagram.com/", "fbclid=abc", "Instagram"],
  ["https://www.instagram.com/", "", "Instagram"],
  ["https://www.messenger.com/", "", "Messenger"],
  ["https://www.threads.net/", "", "Threads"],
  // In-app browsers often send no Referer; fbclid still marks the tap.
  [null, "fbclid=abc", ANY_META_APP],
  ["https://bitesync.io/blog", "fbclid=abc", ANY_META_APP],
  // X: posts go through t.co; ads carry twclid or a paid utm_medium.
  ["https://t.co/", "", "X"],
  ["https://x.com/someone/status/1", "", "X"],
  ["https://mobile.twitter.com/", "", "X"],
  [null, "utm_source=x", "X"],
  [null, "utm_source=Twitter&utm_medium=social", "X"],
  ["https://t.co/", "twclid=2-abc", X_AD],
  [null, "twclid=2-abc", X_AD],
  [null, "utm_source=x&utm_medium=paid", X_AD],
  [null, "utm_source=twitter&utm_medium=cpc&utm_campaign=trial", X_AD],
  ["https://t.co/", "utm_source=x&utm_medium=paid_social", X_AD],
  // A paid medium from somewhere other than X isn't an X ad.
  [null, "utm_source=newsletter&utm_medium=paid", null],
  // Product Hunt: its site, or the tag it adds when there's no Referer.
  ["https://www.producthunt.com/", "", PRODUCT_HUNT],
  ["https://www.producthunt.com/products/bitesync", "ref=producthunt", PRODUCT_HUNT],
  [null, "ref=producthunt", PRODUCT_HUNT],
  [null, "utm_source=producthunt&utm_medium=email", PRODUCT_HUNT],
  ["https://t.co/", "ref=producthunt", PRODUCT_HUNT],
  [null, "ref=friend&utm_source=ProductHunt", PRODUCT_HUNT],
  [null, "ref=somewhere", null],
  ["https://notproducthunt.com/", "", null],
  // Not shared-link visits.
  ["https://chatgpt.com/", "", null],
  ["https://www.google.com/", "", null],
  ["https://bitesync.io/", "", null],
  ["https://notfacebook.com.example.org/", "", null],
  ["https://bt.co/", "", null],
  ["https://notx.com/", "", null],
  ["not a url", "", null],
  [null, "", null],
];

for (const [referer, query, expected] of cases) {
  const hit = identifySocialReferral(referer, new URLSearchParams(query));
  assert.equal(hit?.bot ?? null, expected, `referer=${referer} query=${query}`);
  if (hit) assert.equal(hit.kind, "social");
}

console.log(`socialReferrals: ${cases.length} cases passed`);
