import { dailyCalorieBand } from "@/lib/planner/calorie-bands";
import {
  dayCaloriesFromRows,
  pickMainSlotByWeekUses,
  tuneDayTowardCalorieBand,
  type PlanCalorieRow,
  type PlanRecipeMeta,
} from "@/lib/planner/plan-calorie-tuning";

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}

// --- pickMainSlotByWeekUses -------------------------------------------------

{
  const dinner = { idx: 3, candidates: [{ id: "turkey" }] };
  const lunch = { idx: 2, candidates: [{ id: "tuna" }] };

  const twice = new Map([["turkey", 2]]);
  const picked = pickMainSlotByWeekUses([dinner, lunch], twice);
  assert(picked?.idx === 2, "a dinner the week has twice gives way to a fresh lunch");

  const lunchUsedTwice = new Map([["turkey", 2], ["tuna", 2]]);
  const third = pickMainSlotByWeekUses([dinner, lunch], lunchUsedTwice);
  assert(third?.idx === 3 && third.candidates[0]?.id === "turkey", "with nothing fresh, a third use is allowed");

  const dinnerThrice = new Map([["turkey", 3], ["tuna", 2]]);
  const lunchFirst = pickMainSlotByWeekUses([dinner, lunch], dinnerThrice);
  assert(lunchFirst?.idx === 2, "a lunch used twice beats a dinner used three times");

  // When every candidate is in the week 3+ times a repeat is still allowed:
  // on a small library it can be the only way to keep the day's calories in band.
  const full = new Map([["turkey", 3], ["tuna", 4]]);
  const lastResort = pickMainSlotByWeekUses([dinner, lunch], full);
  assert(lastResort?.idx === 3, "with nothing under 3 uses, the first slot's candidates come back");
  assert(pickMainSlotByWeekUses([], new Map()) === null, "no slots, no pick");
}

// --- the 7 Dec review-account week ------------------------------------------
// Every day starts over its calorie band because of a heavy dinner, and the
// turkey bowl is the lightest dinner. Before this change the tuner went
// straight back to it whenever the fresh dinners ran out.

const target = 2300;
const band = dailyCalorieBand(target);
const mealPlanId = "plan-1";

const pool: PlanRecipeMeta[] = [
  { id: "porridge", name: "Orange Porridge", calories: 450, protein: 20, ingredientNames: ["oats", "milk", "orange"] },
  { id: "curry", name: "Chicken Curry with Rice", calories: 850, protein: 50, ingredientNames: ["chicken", "rice", "curry paste"] },
  { id: "tuna", name: "Tuna Salad Wrap", calories: 750, protein: 45, ingredientNames: ["tuna", "tortilla", "lettuce"] },
  { id: "turkey", name: "Turkey Sweet Potato Bowl", calories: 700, protein: 55, ingredientNames: ["turkey mince", "sweet potato"] },
  { id: "cod", name: "Cod Potato Bowl", calories: 960, protein: 60, ingredientNames: ["cod", "potato"] },
  { id: "lentils", name: "Lentils Curry with Rice", calories: 980, protein: 35, ingredientNames: ["lentils", "rice"] },
  { id: "cottage", name: "Cottage Cheese & Raspberry", calories: 200, protein: 20, ingredientNames: ["cottage cheese", "raspberries"] },
];
const heavyDinners = Array.from({ length: 7 }, (_, d) => ({
  id: `heavy-${d}`,
  name: `Beef Chilli ${d}`,
  calories: 1000,
  protein: 50,
  ingredientNames: ["beef mince", "kidney beans"],
}));

const calById = new Map([...pool, ...heavyDinners].map((r) => [r.id, r.calories]));
const proById = new Map([...pool, ...heavyDinners].map((r) => [r.id, r.protein]));
const row = (day: number, meal_type: PlanCalorieRow["meal_type"], recipe_id: string): PlanCalorieRow => ({
  meal_plan_id: mealPlanId,
  recipe_id,
  day_of_week: day,
  meal_type,
  slot_index: 0,
  quick_add_name: null,
  quick_add_calories: null,
});

const rows: PlanCalorieRow[] = [];
for (let d = 0; d < 7; d++) {
  rows.push(row(d, "breakfast", "porridge"), row(d, "lunch", "curry"), row(d, "dinner", `heavy-${d}`), row(d, "snack", "cottage"));
}
assert(dayCaloriesFromRows(rows, 0, calById) > band.max, "setup: each day starts over band");

for (let d = 0; d < 7; d++) {
  tuneDayTowardCalorieBand({
    rows,
    day: d,
    pool,
    calById,
    proById,
    mealPlanId,
    dailyTarget: target,
    dailyProteinTarget: 0,
    snackCountPerDay: 1,
    allowedRecipeIds: new Set(pool.map((r) => r.id)),
    goalBias: "neutral",
    // Snack trimming is its own pass with its own tests; keep it out of this one.
    trimSnacksWhileOver: () => {},
    trimSnacksIfOverMacroCaps: () => {},
  });
}

const uses = new Map<string, number>();
for (const r of rows) uses.set(r.recipe_id, (uses.get(r.recipe_id) ?? 0) + 1);
const dinners = rows.filter((r) => r.meal_type === "dinner").map((r) => r.recipe_id);
// The old tuner put the turkey bowl in 5 dinners here, going straight back to
// it whenever the fresh dinners ran out. Now the less-used ones go first, and
// the turkey bowl repeats only where nothing else brings the day into band.
assert((uses.get("turkey") ?? 0) <= 4, `turkey bowl in ${uses.get("turkey")} meals: ${dinners.join(", ")}`);
for (const id of ["cod", "lentils", "tuna"]) {
  assert((uses.get(id) ?? 0) <= 3, `"${id}" in ${uses.get(id)} meals, though less-used recipes fitted`);
}
const inBand = [0, 1, 2, 3, 4, 5, 6].filter((d) => {
  const kcal = dayCaloriesFromRows(rows, d, calById);
  return kcal >= band.min && kcal <= band.max;
}).length;
assert(inBand === 7, `variety must not cost calorie accuracy: ${inBand}/7 days in band`);

console.log("main-repeat-cap.test.ts: all assertions passed");
