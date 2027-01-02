import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { APP_EVENT_NAMES } from "@/lib/analytics/appEvents";

/**
 * Every event in the list has to be sent from somewhere. Four payment events
 * sat in it for weeks without being wired up, and a count of zero looked like
 * nobody paying attention rather than nothing being recorded.
 */
const NOT_SENT_YET = new Set<string>(["paywall_viewed", "purchase_started", "purchase_completed", "purchase_restored"]);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.ts$|appEvents\.ts$/.test(entry.name) ? [path] : [];
  });
}

const files = ["app", "components", "lib"].flatMap(sources).map((path) => ({ path, text: readFileSync(path, "utf8") }));
const code = files.map((f) => f.text).join("\n");

for (const name of APP_EVENT_NAMES) {
  const sent = code.includes(`"${name}"`);
  if (!sent && !NOT_SENT_YET.has(name)) throw new Error(`${name} is listed but never sent`);
  if (sent && NOT_SENT_YET.has(name)) throw new Error(`${name} is sent now: take it off NOT_SENT_YET`);
}

// A helper nobody calls records nothing either.
const helpers = [...readFileSync("lib/analytics/events.ts", "utf8").matchAll(/export function (track\w+)/g)].map((m) => m[1]);
for (const helper of helpers) {
  const used = files.some((f) => !f.path.endsWith("lib/analytics/events.ts") && f.text.includes(`${helper}(`));
  if (!used) throw new Error(`${helper} is never called`);
}

console.log("eventsAreSent tests passed");
