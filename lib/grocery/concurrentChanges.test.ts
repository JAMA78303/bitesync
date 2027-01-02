import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { SupabaseClient } from "@supabase/supabase-js";
import { reportConcurrentChanges, runConcurrentChanges } from "@/lib/grocery/concurrentChanges";

/**
 * Two phones at once used to double the grocery list. This runs the real list
 * code against a pretend database whose every answer takes a random moment, so
 * the two phones' steps interleave differently each round. The same rounds run
 * against a real database with scripts/verify-grocery-concurrency.ts.
 */

type Row = Record<string, unknown>;
type Filter = (row: Row) => boolean;

class PretendDatabase {
  tables = new Map<string, Row[]>();
  refused = 0;
  private nextId = 0;
  constructor(private hasFunctions: boolean) {}

  rows(table: string): Row[] {
    if (!this.tables.has(table)) this.tables.set(table, []);
    return this.tables.get(table)!;
  }

  add(table: string, row: Row): Row {
    const defaults = table === "grocery_items" ? { is_checked: false, is_manual: false, archived_at: null, removed_by_user: null } : {};
    const added = { id: `${table}-${String(++this.nextId).padStart(6, "0")}`, ...defaults, ...row };
    this.rows(table).push(added);
    return added;
  }

  /** What sql/2027-01-02_grocery_list_lock.sql puts in the fingerprint. */
  private state(plan: string): string {
    const entries = this.rows("meal_plan_entries").filter((e) => e.meal_plan_id === plan);
    const { grocery_scope_days, grocery_scope_meals } = this.rows("meal_plans").find((p) => p.id === plan)!;
    return JSON.stringify([
      [grocery_scope_days ?? null, grocery_scope_meals ?? null],
      entries,
      this.rows("recipe_ingredients").filter((i) => entries.some((e) => e.recipe_id === i.recipe_id)),
      this.rows("grocery_items").filter((g) => g.meal_plan_id === plan && !g.is_manual && (!g.archived_at || g.removed_by_user !== null)),
    ]);
  }

  rpc(name: string, args: Row): { data: unknown; error: { code: string; message: string } | null } {
    const plan = args.p_meal_plan_id as string;
    const live = (g: Row) => g.meal_plan_id === plan && !g.archived_at && !g.is_manual;
    const now = new Date().toISOString();
    if (name === "replace_grocery_items") {
      this.rows("grocery_items").filter(live).forEach((g) => Object.assign(g, { archived_at: now }));
      (args.p_items as Row[]).forEach((item) => this.add("grocery_items", { meal_plan_id: plan, ...item }));
      return { data: null, error: null };
    }
    if (!this.hasFunctions) return { data: null, error: { code: "PGRST202", message: `Could not find the function public.${name}` } };
    if (name === "grocery_list_state") return { data: this.state(plan), error: null };
    assert.equal(name, "apply_grocery_changes");
    if (args.p_state !== this.state(plan)) {
      this.refused++;
      return { data: false, error: null };
    }
    const remove = args.p_remove as string[];
    this.rows("grocery_items")
      .filter((g) => live(g) && remove.includes(g.id as string))
      .forEach((g) => Object.assign(g, { archived_at: now, removed_by_user: false }));
    (args.p_add as Row[]).forEach((item) => this.add("grocery_items", { meal_plan_id: plan, ...item }));
    const scope = args.p_scope as { days: unknown; meals: unknown } | null;
    if (scope) {
      this.rows("grocery_items").filter((g) => g.meal_plan_id === plan && g.removed_by_user).forEach((g) => Object.assign(g, { removed_by_user: null }));
      Object.assign(this.rows("meal_plans").find((p) => p.id === plan)!, { grocery_scope_days: scope.days, grocery_scope_meals: scope.meals });
    }
    return { data: true, error: null };
  }

  /** The parts of the Supabase client the list code uses. */
  client(userId: string): SupabaseClient {
    const soon = <T,>(work: () => T) => new Promise<T>((resolve) => setTimeout(() => resolve(structuredClone(work())), Math.random() * 4));
    const from = (table: string) => {
      const filters: Filter[] = [];
      let work = () => this.rows(table).filter((row) => filters.every((matches) => matches(row)));
      let single = false;
      const query = {
        select: () => query,
        order: () => query,
        insert: (rows: Row | Row[]) => ((work = () => [rows].flat().map((row) => this.add(table, row))), query),
        update: (values: Row) => {
          const matching = work;
          work = () => matching().map((row) => Object.assign(row, values));
          return query;
        },
        eq: (key: string, value: unknown) => (filters.push((row) => row[key] === value), query),
        is: (key: string, value: unknown) => (filters.push((row) => (row[key] ?? null) === value), query),
        not: (key: string, _is: string, value: unknown) => (filters.push((row) => (row[key] ?? null) !== value), query),
        in: (key: string, values: unknown[]) => (filters.push((row) => values.includes(row[key])), query),
        single: () => ((single = true), query),
        maybeSingle: () => ((single = true), query),
        then: (resolve: (answer: unknown) => unknown, reject: (reason: unknown) => unknown) =>
          soon(() => {
            const rows = work();
            return { data: single ? (rows[0] ?? null) : rows, error: null };
          }).then(resolve, reject),
      };
      return query;
    };
    return {
      from,
      rpc: (name: string, args: Row) => soon(() => this.rpc(name, args)),
      auth: { getUser: async () => ({ data: { user: { id: userId } }, error: null }) },
    } as unknown as SupabaseClient;
  }
}

async function main() {
  // Outside Next.js there's no page to refresh.
  require.cache[require.resolve("next/cache")] = { exports: { revalidatePath() {} } } as NodeJS.Module;
  const grocery = await import("@/lib/supabase/grocery");
  const run = (db: PretendDatabase, rounds: number) =>
    runConcurrentChanges({ phones: [db.client("sam"), db.client("sam")], userId: "sam", grocery, rounds });

  const db = new PretendDatabase(true);
  assert.equal(reportConcurrentChanges(await run(db, 12)), 0, "the list matches the plan however the two phones overlap");
  assert.ok(db.refused > 0, "the phones did get in each other's way");

  // The rounds do find the fault: saving the old way, as on a database that
  // hasn't had the new file run on it, doubles the food.
  const before = await run(new PretendDatabase(false), 12);
  assert.match(before["two phones each swap a dinner"]!.problems.join(), /is listed 2 times/, "the old way doubles");

  // The pretend functions stand in for the real ones, so check those still exist as the app calls them.
  const sql = readFileSync("sql/2027-01-02_grocery_list_lock.sql", "utf8");
  for (const name of ["grocery_list_state(p_meal_plan_id uuid)", "apply_grocery_changes(", "p_state text", "p_add jsonb", "p_remove uuid[]", "p_scope jsonb"]) {
    assert.ok(sql.includes(name), `the SQL has ${name}`);
  }
  console.log("concurrentChanges tests passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
