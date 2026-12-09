import { AsyncLocalStorage } from "node:async_hooks";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

/**
 * A client standing in for the signed-in user's, for work done on someone's
 * behalf when nobody is signed in: the Friday job that plans next week
 * (app/api/cron/auto-plan-week). Set only by runWithSupabaseClient, which
 * only that job calls, after checking CRON_SECRET.
 */
const scopedClient = new AsyncLocalStorage<SupabaseClient>();

/**
 * Runs `fn` with createClient() returning `client`, so the planner, grocery
 * list and access checks work unchanged for the user that client acts as
 * (lib/supabase/acting-user.ts).
 */
export function runWithSupabaseClient<T>(client: SupabaseClient, fn: () => Promise<T>): Promise<T> {
  return scopedClient.run(client, fn);
}

export async function createClient() {
  const scoped = scopedClient.getStore();
  if (scoped) return scoped;

  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Called from a Server Component — cookies are read-only here.
            // Middleware / proxy refreshes the session on the response instead.
          }
        },
      },
    },
  );
}
