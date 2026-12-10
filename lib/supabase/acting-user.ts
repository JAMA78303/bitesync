import type { SupabaseClient, User } from "@supabase/supabase-js";

/**
 * A service-role client that answers auth.getUser() with one fixed user, for
 * the Friday job that plans next week while nobody is signed in
 * (app/api/cron/auto-plan-week, via runWithSupabaseClient).
 *
 * The service role skips row level security, so this is only safe for code
 * whose every query is scoped to the user by itself. The planning path is:
 * meal_plans and recipes filter on user_id, and entries, grocery items,
 * ingredients and nutrition are read through plan or recipe ids that came
 * from those (checked 9 Dec 2026, lib/planner/auto-week.ts). Don't use it for
 * anything else without the same check.
 */
export function actingUserClient(service: SupabaseClient, user: User): SupabaseClient {
  const auth = new Proxy(service.auth, {
    get(target, prop) {
      if (prop === "getUser") return async () => ({ data: { user }, error: null });
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return new Proxy(service, {
    get(target, prop) {
      if (prop === "auth") return auth;
      const value = Reflect.get(target, prop, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}
