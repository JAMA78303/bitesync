import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";
import { createSupabaseAuthAdmin } from "@/lib/supabase/admin";
import { actingUserClient } from "@/lib/supabase/acting-user";
import { runWithSupabaseClient } from "@/lib/supabase/server";
import { resolveAccess } from "@/lib/billing/access";
import { autoPlanNextWeek } from "@/lib/planner/auto-week";
import { autoWeekAccountSkip, finishedSetup, type AutoWeekResult } from "@/lib/planner/auto-week-rules";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// One person's week: a Claude call (40 s ceiling) plus saving it and the list.
export const maxDuration = 60;

/**
 * Week 2 fills itself (lib/planner/auto-week-rules.ts). Vercel Cron calls this
 * every Friday; it finds who can have next week planned and calls itself once
 * per person with ?user=, so each plan gets its own time limit and nobody's
 * run can see another's (getAccess is cached per request).
 *
 * Both calls need `Authorization: Bearer $CRON_SECRET`, which Vercel Cron
 * sends. Without the secret set, the endpoint stays closed.
 */
function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// The live site, not the request's own address: a vercel.app address can sit
// behind Vercel's deployment protection, which would turn the calls away.
const SITE = process.env.VERCEL_ENV === "production" ? "https://bitesync.io" : null;
const PER_USER_TIMEOUT_MS = 58_000;

export async function GET(request: Request) {
  if (!isAuthorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const userId = new URL(request.url).searchParams.get("user");
  if (userId !== null) {
    if (!UUID.test(userId)) return NextResponse.json({ error: "Bad user id" }, { status: 400 });
    return NextResponse.json(await planOne(userId));
  }
  return NextResponse.json(await planEveryone(request));
}

async function planOne(userId: string): Promise<AutoWeekResult> {
  const admin = createSupabaseAuthAdmin();
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error || !data.user) return { status: "error", error: error?.message ?? "No such user" };
  const client = actingUserClient(createServiceClient(), data.user);
  try {
    const result = await runWithSupabaseClient(client, () => autoPlanNextWeek(new Date()));
    if (result.status === "error") console.error("[auto-plan-week]", userId, result.error);
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[auto-plan-week]", userId, message);
    return { status: "error", error: message };
  }
}

type ProfileRow = {
  id: string;
  subscription_status: string | null;
  stripe_subscription_id: string | null;
  first_run_completed: boolean | null;
  has_completed_onboarding: boolean | null;
};

async function planEveryone(request: Request) {
  const supabase = createServiceClient();

  // Nothing to do until sql/2026-12-09_week_autofill.sql has run.
  const probe = await supabase.from("meal_plans").select("auto_planned_at").limit(1);
  if (probe.error) {
    console.error("[auto-plan-week] not running:", probe.error.message);
    return { skipped: "sql/2026-12-09_week_autofill.sql has not run" };
  }

  const { data: profiles, error } = await supabase
    .from("profiles")
    .select("id, subscription_status, stripe_subscription_id, first_run_completed, has_completed_onboarding");
  if (error) {
    console.error("[auto-plan-week] profiles:", error.message);
    return { error: error.message };
  }

  const users = await allUsers();
  const now = new Date();
  const eligible = ((profiles ?? []) as ProfileRow[]).filter((p) => {
    const user = users.get(p.id);
    if (!user) return false;
    const access = resolveAccess({
      subscriptionStatus: p.subscription_status,
      createdAt: user.created_at,
      emailConfirmedAt: user.email_confirmed_at,
      appMetadata: user.app_metadata,
      hadSubscription: Boolean(p.stripe_subscription_id),
      now,
    });
    return autoWeekAccountSkip({ hasPro: access.hasPro, canPlan: access.canPlan, finishedSetup: finishedSetup(p) }) === null;
  });

  const site = SITE ?? new URL(request.url).origin;
  const results = await Promise.all(
    eligible.map(async (p): Promise<AutoWeekResult> => {
      try {
        const res = await fetch(`${site}/api/cron/auto-plan-week?user=${p.id}`, {
          headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
          signal: AbortSignal.timeout(PER_USER_TIMEOUT_MS),
          cache: "no-store",
        });
        if (!res.ok) return { status: "error", error: `HTTP ${res.status}` };
        return (await res.json()) as AutoWeekResult;
      } catch (err) {
        return { status: "error", error: err instanceof Error ? err.message : String(err) };
      }
    }),
  );

  const summary = {
    checked: profiles?.length ?? 0,
    eligible: eligible.length,
    planned: results.filter((r) => r.status === "planned").length,
    plannedWithAi: results.filter((r) => r.status === "planned" && r.ai).length,
    skipped: countBy(results.flatMap((r) => (r.status === "skipped" ? [r.reason] : []))),
    errors: results.filter((r) => r.status === "error").length,
  };
  console.log("[auto-plan-week]", JSON.stringify(summary));
  return summary;
}

/** Every login, for trial dates and comped Pro (only the service role can read them). */
async function allUsers(): Promise<Map<string, User>> {
  const admin = createSupabaseAuthAdmin();
  const users = new Map<string, User>();
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) {
      console.error("[auto-plan-week] listUsers:", error.message);
      break;
    }
    for (const user of data.users) users.set(user.id, user);
    if (data.users.length < 1000) break;
  }
  return users;
}

function countBy(values: string[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const v of values) out[v] = (out[v] ?? 0) + 1;
  return out;
}
