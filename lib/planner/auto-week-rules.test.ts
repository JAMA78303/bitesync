import { autoWeekAccountSkip, autoWeekPlannerSkip, finishedSetup, nextWeekStart } from "@/lib/planner/auto-week-rules";
import { actingUserClient } from "@/lib/supabase/acting-user";
import type { SupabaseClient, User } from "@supabase/supabase-js";

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg);
}

function eq<T>(actual: T, expected: T, msg: string): void {
  assert(actual === expected, `${msg}: expected ${String(expected)}, got ${String(actual)}`);
}

// Next week from any day of the week, including the Friday the job runs on
// and the Sunday before the Monday.
eq(nextWeekStart(new Date("2026-12-11T17:00:00")), "2026-12-14", "Friday → next Monday");
eq(nextWeekStart(new Date("2026-12-13T23:30:00")), "2026-12-14", "Sunday night → next day");
eq(nextWeekStart(new Date("2026-12-14T00:30:00")), "2026-12-21", "Monday → the Monday after");
eq(nextWeekStart(new Date("2026-12-31T12:00:00")), "2027-01-04", "across the new year");

// Who can have a week planned.
eq(autoWeekAccountSkip({ hasPro: true, canPlan: true, finishedSetup: true }), null, "trial or Pro, set up");
eq(autoWeekAccountSkip({ hasPro: false, canPlan: true, finishedSetup: true }), "no-access", "legacy free plan");
eq(autoWeekAccountSkip({ hasPro: false, canPlan: false, finishedSetup: true }), "no-access", "trial ended");
eq(autoWeekAccountSkip({ hasPro: true, canPlan: false, finishedSetup: true }), "no-access", "can't plan");
eq(autoWeekAccountSkip({ hasPro: true, canPlan: true, finishedSetup: false }), "setup", "setup not finished");

eq(finishedSetup({ first_run_completed: true }), true, "first run done");
eq(finishedSetup({ has_completed_onboarding: true, first_run_completed: false }), true, "older onboarding done");
eq(finishedSetup({ first_run_completed: false, has_completed_onboarding: null }), false, "neither");
eq(finishedSetup(null), false, "no profile");

// A week with meals is never touched; a cleared auto week stops the next one.
eq(autoWeekPlannerSkip({ nextWeekHasMeals: false, lastAutoWeekCleared: false }), null, "empty week, nothing cleared");
eq(autoWeekPlannerSkip({ nextWeekHasMeals: true, lastAutoWeekCleared: false }), "planned", "week has meals");
eq(autoWeekPlannerSkip({ nextWeekHasMeals: true, lastAutoWeekCleared: true }), "planned", "has meals beats cleared");
eq(autoWeekPlannerSkip({ nextWeekHasMeals: false, lastAutoWeekCleared: true }), "cleared", "cleared the last one");

// The acting client answers getUser with its user and passes everything else through.
async function actingClient() {
  const user = { id: "u-1" } as User;
  const calls: string[] = [];
  const service = {
    from(table: string) {
      calls.push(table);
      return { table };
    },
    auth: {
      getUser: async () => ({ data: { user: { id: "service" } }, error: null }),
      admin: { tag: "admin" },
    },
  } as unknown as SupabaseClient;
  const client = actingUserClient(service, user);
  const got = await client.auth.getUser();
  eq(got.data.user?.id, "u-1", "getUser returns the acting user");
  eq((client.auth as unknown as { admin: { tag: string } }).admin.tag, "admin", "other auth members pass through");
  eq((client.from("meal_plans") as unknown as { table: string }).table, "meal_plans", "from() passes through");
  eq(calls.join(","), "meal_plans", "from() called on the service client");
}

actingClient()
  .then(() => console.log("auto-week-rules: all passed"))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
