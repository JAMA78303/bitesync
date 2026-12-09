import { visitSourceSlug } from "@/lib/analytics/visitSource";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

function source(referrer: string, query = ""): string {
  return visitSourceSlug(referrer, new URLSearchParams(query));
}

assert(source("", "utm_source=x&utm_medium=paid") === "x_ad", "the X ad link is x_ad");
assert(source("https://t.co/abc", "utm_source=x&utm_medium=paid") === "x_ad", "an X ad wins over t.co");
assert(source("https://t.co/abc") === "x", "a shared X link is x");
assert(source("https://chatgpt.com/") === "chatgpt", "ChatGPT by referrer");
assert(source("", "utm_source=chatgpt.com") === "chatgpt", "ChatGPT by utm tag");
assert(source("https://www.google.com/") === "search", "Google is search");
assert(source("https://www.bing.com/search?q=x") === "search", "Bing is search");
assert(source("https://bitesync.io/blog/x") === "site", "our own pages are site");
assert(source("https://www.bitesync.io/") === "site", "www is ours too");
assert(source("https://example.org/post") === "other", "anything else is other");
assert(source("") === "direct", "no referrer and no tag is direct");
assert(source("not a url") === "direct", "a broken referrer counts as direct");
assert(/^[a-z0-9_]{1,30}$/.test(source("https://instagram.com/")), "slugs are short and plain");

console.log("visitSource: all passed");
