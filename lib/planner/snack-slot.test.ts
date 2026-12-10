import {
  ensureDailySnackCoverage,
  nextSnackSlotIndex,
  type PlanCalorieRow,
  type PlanRecipeMeta,
} from "@/lib/planner/plan-calorie-tuning";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

const PLAN = "plan-1";
const row = (day: number, meal_type: PlanCalorieRow["meal_type"], slot_index: number, recipe_id: string): PlanCalorieRow => ({
  meal_plan_id: PLAN,
  recipe_id,
  day_of_week: day,
  meal_type,
  slot_index,
  quick_add_name: null,
  quick_add_calories: null,
});

// The lowest free slot, not the snack count.
assert(nextSnackSlotIndex([], 0) === 0, "no snacks → slot 0");
assert(nextSnackSlotIndex([row(0, "snack", 0, "a")], 0) === 1, "slot 0 taken → slot 1");
assert(nextSnackSlotIndex([row(0, "snack", 1, "a")], 0) === 0, "only slot 1 taken → slot 0 (the 9 Dec bug)");
assert(nextSnackSlotIndex([row(0, "snack", 0, "a"), row(0, "snack", 1, "b")], 0) === 2, "0 and 1 taken → 2");
assert(nextSnackSlotIndex([row(0, "snack", 0, "a"), row(0, "snack", 2, "b")], 0) === 1, "gap at 1 → 1");
assert(nextSnackSlotIndex([row(1, "snack", 0, "a"), row(0, "lunch", 0, "b")], 0) === 0, "other days and mains don't count");

// Snack coverage on a day whose only snack sits in slot 1: the added snack
// must not reuse slot 1, or saving the week drops it as a duplicate.
const mk = (id: string, name: string, calories: number, ingredientNames: string[]): PlanRecipeMeta => ({
  id,
  name,
  calories,
  protein: 15,
  ingredientNames,
});
const pool: PlanRecipeMeta[] = [
  mk("oats", "Strawberry Porridge", 450, ["oats", "milk", "strawberries"]),
  mk("cod", "Cod Potato Bowl", 650, ["cod", "potato", "peas"]),
  mk("turkey", "Turkey Sweet Potato Bowl", 650, ["turkey mince", "sweet potato", "spinach"]),
  mk("cottage", "Cottage Cheese & Raspberry", 180, ["cottage cheese", "raspberries"]),
  mk("eggs", "Boiled Eggs with Tomato", 190, ["eggs", "tomato"]),
];
const calById = new Map(pool.map((r) => [r.id, r.calories]));
const rows: PlanCalorieRow[] = [
  row(0, "breakfast", 0, "oats"),
  row(0, "lunch", 0, "cod"),
  row(0, "dinner", 0, "turkey"),
  row(0, "snack", 1, "cottage"),
];
const logs: string[] = [];
const warn = console.warn;
console.warn = (...args: unknown[]) => logs.push(args.join(" "));
try {
  ensureDailySnackCoverage({
    rows,
    days: [0],
    pool,
    calById,
    mealPlanId: PLAN,
    dailyTarget: 2300,
    snackCountPerDay: 2,
    allowedRecipeIds: new Set(pool.map((r) => r.id)),
    tuneDay: () => {},
  });
} finally {
  console.warn = warn;
}
const snacks = rows.filter((r) => r.day_of_week === 0 && r.meal_type === "snack");
assert(snacks.length === 2, `day gets its second snack (got ${snacks.length}; ${logs.join(" | ")})`);
const slots = snacks.map((r) => r.slot_index).sort();
assert(new Set(slots).size === slots.length, `snack slots are distinct (got ${slots.join(",")})`);
assert(slots.join(",") === "0,1", `added snack fills slot 0 (got ${slots.join(",")})`);

console.log("snack-slot: all passed");
