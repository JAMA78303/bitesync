import {
  DINNER_REMINDER_DAYS,
  dinnerReminders,
  freezerFood,
  parseNativeReminderPrefs,
  type UpcomingDinner,
} from "@/lib/native/dinnerReminders";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

function local(iso: string, hour = 12, minute = 0): Date {
  const d = new Date(`${iso}T00:00:00`);
  d.setHours(hour, minute, 0, 0);
  return d;
}

const dinner = (date: string, name: string, defrost: string | null = null, recipeId: string | null = `id-${date}`): UpcomingDinner => ({
  date,
  name,
  defrost,
  recipeId,
});

// Monday 28 Dec 2026: tonight's meal, and tomorrow's salmon to move to the fridge.
const monday = local("2026-12-28");
const two = dinnerReminders(monday, [dinner("2026-12-28", "Chicken Curry with Rice", "chicken"), dinner("2026-12-29", "Salmon Rice Bowl", "salmon")]);
assert(two.length === 2, "one reminder per planned evening");
assert(two[0]!.title === "Tonight: Chicken Curry with Rice", "names tonight's meal");
assert(two[0]!.body === "Tap for the recipe. Tomorrow needs salmon: if yours is frozen, move it to the fridge tonight.", "says what to defrost for tomorrow");
assert(two[0]!.url === "/recipes/id-2026-12-28", "opens tonight's recipe");
assert(two[0]!.at.getHours() === 17 && two[0]!.at.getDate() === 28, "5pm on the day");
assert(two[1]!.body === "Tap for the recipe.", "no tip when nothing needs defrosting tomorrow");

// A long name would be cut off in the title, so it leads the text instead.
const long = dinnerReminders(monday, [dinner("2026-12-28", "Turkey, Mushroom And Broccoli With Roasted Sweet Potato")])[0]!;
assert(long.title === "Tonight’s dinner", "short title for a long name");
assert(long.body === "Turkey, Mushroom And Broccoli With Roasted Sweet Potato. Tap for the recipe.", "the full name is in the text");
const longAhead = dinnerReminders(monday, [dinner("2026-12-29", "Baked Salmon With Quinoa And Roasted Veg", "salmon")])[0]!;
assert(longAhead.title === "Tomorrow’s dinner" && longAhead.body.startsWith("Baked Salmon With Quinoa And Roasted Veg. If your salmon"), "same for tomorrow's");

// After 5pm today's reminder is gone, not sent late.
const evening = dinnerReminders(local("2026-12-28", 17, 0), [dinner("2026-12-28", "A"), dinner("2026-12-29", "B")]);
assert(evening.length === 1 && evening[0]!.title === "Tonight: B", "a time that has passed is skipped");

// Nothing tonight, but tomorrow needs the freezer.
const ahead = dinnerReminders(monday, [dinner("2026-12-29", "Salmon Rice Bowl", "salmon")]);
assert(ahead[0]!.title === "Tomorrow: Salmon Rice Bowl" && ahead[0]!.date === "2026-12-28", "the defrost tip goes the evening before");
assert(dinnerReminders(monday, [dinner("2026-12-29", "Lentil Curry")]).length === 1, "an empty evening with nothing to defrost gets no reminder");
assert(dinnerReminders(monday, []).length === 0, "no plan, no reminders");

// An archived recipe's page doesn't open, so the tap goes to Today.
assert(dinnerReminders(monday, [dinner("2026-12-28", "Old Stew", null, null)])[0]!.url === "/today", "archived recipe opens Today");

// Two weeks at most, across the new year and the March clock change.
const month = (start: string) =>
  Array.from({ length: 30 }, (_, i) => {
    const d = local(start);
    d.setDate(d.getDate() + i);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return dinner(iso, iso);
  });
for (const start of ["2026-12-28", "2027-03-22"]) {
  const all = dinnerReminders(local(start), month(start));
  assert(all.length === DINNER_REMINDER_DAYS, `${start}: two weeks of reminders`);
  assert(all.every((r) => r.at.getHours() === 17), `${start}: always 5pm`);
  assert(new Set(all.map((r) => r.date)).size === all.length, `${start}: one a day`);
}

// Meat and fish people freeze, and names that only sound like them.
const foods: [string[], string | null][] = [
  [["Olive Oil", "Chicken Breast", "Rice"], "chicken"],
  [["salmon", "peas"], "salmon"],
  [["Shrimp", "Kale"], "shrimp"],
  [["king prawns"], "prawns"],
  [["Beef Mince", "beef stock cube"], "beef"],
  [["sirloin steak"], "beef"],
  [["Cod", "Quinoa"], "cod"],
  [["tuna", "sweet potato"], null],
  [["chickpeas", "chicken stock"], null],
  [["beef tomato", "feta cheese"], null],
  [["smoked salmon"], null],
  [["vegan chicken pieces"], null],
  [["cooked prawns"], null],
  [["fish sauce", "tofu"], null],
  [["codfish seasoning"], null],
  [[], null],
];
for (const [names, expected] of foods) {
  assert(freezerFood(names) === expected, `${names.join(", ") || "nothing"} → ${expected}, got ${freezerFood(names)}`);
}

// Saved choices, including ones from before this reminder existed.
assert(parseNativeReminderPrefs(null) === null, "never turned on");
assert(parseNativeReminderPrefs("not json") === null, "unreadable");
assert(parseNativeReminderPrefs('{"weeklyPlanReminder":true,"dailyLogReminder":false}')?.dinnerReminder === null, "Sunday only: not asked about dinner yet");
assert(parseNativeReminderPrefs('{"weeklyPlanReminder":true,"dailyLogReminder":true}')?.dinnerReminder === true, "the evening reminder becomes the dinner one");
assert(parseNativeReminderPrefs('{"weeklyPlanReminder":false,"dinnerReminder":false}')?.dinnerReminder === false, "a no stays a no");
assert(parseNativeReminderPrefs('{"weeklyPlanReminder":true,"dinnerReminder":null}')?.dinnerReminder === null, "saving the Sunday one doesn't answer the dinner one");

console.log("dinner reminder tests passed");
