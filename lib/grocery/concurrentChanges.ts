import type { SupabaseClient } from "@supabase/supabase-js";
import { runWithSupabaseClient } from "@/lib/supabase/server";

/**
 * Two phones on one account changing the same week at the same moment. Test
 * code only. The same rounds run twice:
 * - concurrentChanges.test.ts, on every pull request, against a pretend database;
 * - scripts/verify-grocery-concurrency.ts, against a real one on this computer.
 *
 * After each round the list is compared with the plan as it was finally saved,
 * added up here without the code being tested.
 */

const MEALS = ["breakfast", "lunch", "dinner"] as const;
/** Each dish shares foods with the others, so a swap changes amounts as well as items. */
const DISHES: Record<string, Record<string, number>> = {
  "Chicken rice": { "Chicken breast": 150, Rice: 75, Broccoli: 100 },
  "Salmon rice": { Salmon: 130, Rice: 90, Spinach: 60 },
  "Tofu quinoa": { Tofu: 180, Quinoa: 65, Broccoli: 80 },
  "Beef potato": { "Beef mince": 125, Potato: 300, Spinach: 80 },
  "Oats banana": { Oats: 50, Banana: 120 },
  "Yoghurt berries": { "Greek yogurt": 200, Blueberries: 80 },
};
const BREAKFASTS = ["Oats banana", "Yoghurt berries"];
const MAINS = Object.keys(DISHES).filter((name) => !BREAKFASTS.includes(name));

type Grocery = typeof import("@/lib/supabase/grocery");
type Row = { id: string; name: string; quantity: number; is_checked: boolean; is_manual: boolean; archived_at: string | null; removed_by_user: boolean | null };
type Result = { rounds: number; problems: string[] };

const pick = <T,>(from: readonly T[]): T => from[Math.floor(Math.random() * from.length)]!;
const must = <T,>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> => {
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
};

export async function runConcurrentChanges(opts: {
  /** Two sign-ins for the same person. */
  phones: [SupabaseClient, SupabaseClient];
  userId: string;
  grocery: Grocery;
  rounds: number;
}): Promise<Record<string, Result>> {
  const { phones, userId, grocery, rounds } = opts;
  const [db] = phones;
  const on = <T,>(phone: number, work: () => Promise<T>) => runWithSupabaseClient(phones[phone]!, work);

  const recipeIds = new Map<string, string>();
  for (const [name, foods] of Object.entries(DISHES)) {
    const recipe = must(await db.from("recipes").insert({ user_id: userId, name }).select("id").single()) as { id: string };
    recipeIds.set(name, recipe.id);
    must(
      await db
        .from("recipe_ingredients")
        .insert(Object.entries(foods).map(([food, quantity]) => ({ recipe_id: recipe.id, name: food, quantity, unit: "g" })))
        .select("id"),
    );
  }
  const dishOf = new Map([...recipeIds].map(([name, id]) => [id, name]));

  let week = 0;
  /** A new week with every meal planned, and its list. */
  async function newWeek(meals?: ("breakfast" | "lunch" | "dinner")[]): Promise<string> {
    const start = new Date(Date.UTC(2027, 0, 4 + 7 * week++)).toISOString().slice(0, 10);
    const plan = must(await db.from("meal_plans").insert({ user_id: userId, week_start_date: start }).select("id").single()) as { id: string };
    const entries = Array.from({ length: 7 }, (_, day) =>
      MEALS.map((meal) => ({
        meal_plan_id: plan.id,
        recipe_id: recipeIds.get(pick(meal === "breakfast" ? BREAKFASTS : MAINS)),
        day_of_week: day,
        meal_type: meal,
        slot_index: 0,
      })),
    ).flat();
    must(await db.from("meal_plan_entries").insert(entries).select("id"));
    const made = await on(0, () => grocery.generateGroceryList(plan.id, [0, 1, 2, 3, 4, 5, 6], meals ?? [...MEALS]));
    if (!("success" in made)) throw new Error(`no list: ${made.error}`);
    return plan.id;
  }

  /** What the Swap button does: saves the meal, then brings the list into step. */
  const swap = (phone: number, plan: string, day: number, meal: (typeof MEALS)[number], dish?: string) =>
    on(phone, async () => {
      const recipe_id = recipeIds.get(dish ?? pick(meal === "breakfast" ? BREAKFASTS : MAINS));
      const { error } = await phones[phone]!
        .from("meal_plan_entries")
        .update({ recipe_id })
        .eq("meal_plan_id", plan)
        .eq("day_of_week", day)
        .eq("meal_type", meal);
      if (error) throw new Error(error.message);
      const sync = await grocery.syncGroceryList(plan);
      if (sync === "failed") throw new Error("the list couldn't be updated");
    });

  const list = async (plan: string) =>
    (must(await db.from("grocery_items").select("*").eq("meal_plan_id", plan)) as Row[]).map((row) => ({ ...row, quantity: Number(row.quantity) }));

  /** How the list differs from the final saved plan. Empty when it's right. */
  async function wrong(plan: string, meals: readonly string[] = MEALS): Promise<string[]> {
    const entries = must(await db.from("meal_plan_entries").select("recipe_id, meal_type").eq("meal_plan_id", plan)) as { recipe_id: string; meal_type: string }[];
    const need = new Map<string, number>();
    for (const entry of entries.filter((e) => meals.includes(e.meal_type))) {
      for (const [food, grams] of Object.entries(DISHES[dishOf.get(entry.recipe_id)!]!)) need.set(food, (need.get(food) ?? 0) + grams);
    }
    const rows = await list(plan);
    const problems: string[] = [];
    for (const food of new Set([...need.keys(), ...rows.filter((r) => !r.is_manual).map((r) => r.name)])) {
      const mine = rows.filter((r) => r.name === food && !r.is_manual);
      const open = mine.filter((r) => !r.archived_at && !r.is_checked);
      const sum = (of: Row[]) => of.reduce((total, r) => total + r.quantity, 0);
      const had = sum(mine.filter((r) => (!r.archived_at && r.is_checked) || (r.archived_at && r.removed_by_user)));
      const needed = need.get(food) ?? 0;
      // Bought or taken off counts towards it, and an extra under 5% isn't listed.
      const left = needed - had;
      const expected = had > 0 && left <= needed * 0.05 ? 0 : left;
      if (open.length > 1) problems.push(`${food} is listed ${open.length} times`);
      if (Math.abs(sum(open) - expected) > 0.01) problems.push(`${food}: ${sum(open)} g listed, the plan needs ${expected} g`);
    }
    return problems;
  }

  const results: Record<string, Result> = {};
  async function scenario(name: string, round: () => Promise<string[]>) {
    const result: Result = { rounds, problems: [] };
    for (let n = 1; n <= rounds; n++) {
      try {
        result.problems.push(...(await round()).map((problem) => `round ${n}: ${problem}`));
      } catch (err) {
        result.problems.push(`round ${n}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    results[name] = result;
  }

  await scenario("two phones each swap a dinner", async () => {
    const plan = await newWeek();
    await Promise.all([swap(0, plan, 1, "dinner"), swap(1, plan, 4, "dinner")]);
    return wrong(plan);
  });

  await scenario("six quick swaps across two phones", async () => {
    const plan = await newWeek();
    await Promise.all([0, 1, 2, 3, 4, 5].map((day) => swap(day % 2, plan, day, "lunch")));
    return wrong(plan);
  });

  await scenario("one phone swaps a meal while the other puts it back", async () => {
    const plan = await newWeek();
    await swap(0, plan, 2, "dinner", "Chicken rice");
    await Promise.all([swap(0, plan, 2, "dinner", "Beef potato"), swap(1, plan, 2, "dinner", "Chicken rice")]);
    return wrong(plan);
  });

  await scenario("ticks, removals and typed-in items survive", async () => {
    const plan = await newWeek();
    await on(0, () => grocery.addManualGroceryItem(plan, "Bin bags", 1, "pack"));
    await on(0, () => grocery.addManualGroceryItem(plan, "Rice", 2, "packs"));
    const before = (await list(plan)).filter((r) => !r.is_manual && !r.archived_at);
    const [tickFirst, tickDuring, removeFirst, removeDuring] = before;
    await on(0, () => grocery.toggleGroceryItem(tickFirst!.id, true));
    await on(0, () => grocery.deleteGroceryItem(removeFirst!.id));
    await Promise.all([
      swap(0, plan, 1, "dinner"),
      swap(1, plan, 5, "lunch"),
      on(1, () => grocery.toggleGroceryItem(tickDuring!.id, true)),
      on(0, () => grocery.deleteGroceryItem(removeDuring!.id)),
    ]);
    const after = await list(plan);
    const row = (id: string) => after.find((r) => r.id === id)!;
    const problems = await wrong(plan);
    if (!row(tickFirst!.id).is_checked || row(tickFirst!.id).archived_at) problems.push("a ticked item was lost");
    if (!row(removeFirst!.id).archived_at || !row(removeFirst!.id).removed_by_user) problems.push("a removed item came back");
    // Ticked in the same instant: either it stays ticked, or the plan had already replaced it.
    if (!row(tickDuring!.id).is_checked) problems.push("a tick was undone");
    const typed = after.filter((r) => r.is_manual && !r.archived_at).map((r) => `${r.name} ${r.quantity}`).sort();
    if (typed.join() !== "Bin bags 1,Rice 2") problems.push(`typed-in items are now: ${typed.join()}`);
    return problems;
  });

  await scenario("a dinners-only list stays dinners only", async () => {
    const plan = await newWeek(["dinner"]);
    await Promise.all([swap(0, plan, 0, "breakfast"), swap(1, plan, 3, "dinner"), swap(0, plan, 6, "dinner")]);
    return wrong(plan, ["dinner"]);
  });

  await scenario("both phones make the list again at once", async () => {
    const plan = await newWeek();
    const make = (phone: number) => on(phone, () => grocery.generateGroceryList(plan, [0, 1, 2, 3, 4, 5, 6], [...MEALS]));
    await Promise.all([make(0), make(1)]);
    return wrong(plan);
  });

  await scenario("one phone makes a dinners-only list while the other swaps", async () => {
    const plan = await newWeek();
    await Promise.all([
      on(0, () => grocery.generateGroceryList(plan, [0, 1, 2, 3, 4, 5, 6], ["dinner"])),
      swap(1, plan, 2, "dinner"),
      swap(1, plan, 4, "breakfast"),
    ]);
    return wrong(plan, ["dinner"]);
  });

  return results;
}

/** Prints each scenario, and returns how many went wrong. */
export function reportConcurrentChanges(results: Record<string, Result>): number {
  let failed = 0;
  for (const [name, { rounds, problems }] of Object.entries(results)) {
    if (problems.length) failed++;
    console.log(`${problems.length ? "FAIL" : "ok  "} ${name} (${rounds} rounds)${problems.slice(0, 3).map((p) => `\n       ${p}`).join("")}`);
  }
  return failed;
}
