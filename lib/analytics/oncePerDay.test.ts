import { firstViewToday } from "@/lib/analytics/oncePerDay";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

function memoryStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const monday = new Date(2027, 0, 4, 9, 0);
const mondayNight = new Date(2027, 0, 4, 23, 59);
const tuesday = new Date(2027, 0, 5, 0, 1);

const store = memoryStore();
assert(firstViewToday("app", monday, store), "the first open of the day counts");
assert(!firstViewToday("app", mondayNight, store), "a second open the same day doesn't");
assert(firstViewToday("week:a", monday, store), "a different view the same day counts");
assert(!firstViewToday("week:a", monday, store), "and is then remembered too");
assert(firstViewToday("app", tuesday, store), "the next day counts again, minutes after midnight");
assert(firstViewToday("week:a", tuesday, store), "yesterday's other views are forgotten as well");
assert([...store.data.values()].join("").length < 100, "only one day is kept");

assert(firstViewToday("app", monday, null), "no storage: count it");
const blocked = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
};
assert(firstViewToday("app", monday, blocked), "blocked storage: count it, don't throw");

const damaged = memoryStore({ "bitesync.views-sent": "{not json" });
assert(firstViewToday("app", monday, damaged), "a damaged entry doesn't throw");

console.log("oncePerDay tests passed");
