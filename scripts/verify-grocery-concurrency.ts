/**
 * Two phones changing the same week at once, against a real database on this
 * computer (lib/grocery/concurrentChanges.ts has the rounds).
 *
 *   TEST_SUPABASE_URL=http://127.0.0.1:55321 TEST_SUPABASE_ANON_KEY=... TEST_SUPABASE_SERVICE_KEY=... \
 *     npm run verify:grocery-concurrency
 *
 * It makes up an account and deletes it afterwards, so it refuses to run
 * against anything but this computer. It doesn't read .env.local.
 */
import { createClient } from "@supabase/supabase-js";
import { reportConcurrentChanges, runConcurrentChanges } from "@/lib/grocery/concurrentChanges";

async function main() {
  const { TEST_SUPABASE_URL: url = "", TEST_SUPABASE_ANON_KEY: anon = "", TEST_SUPABASE_SERVICE_KEY: service = "" } = process.env;
  if (!["127.0.0.1", "localhost"].includes(URL.canParse(url) ? new URL(url).hostname : "")) {
    throw new Error("TEST_SUPABASE_URL must be a database on this computer (127.0.0.1 or localhost).");
  }
  // Outside Next.js there's no page to refresh.
  require.cache[require.resolve("next/cache")] = { exports: { revalidatePath() {} } } as NodeJS.Module;
  const grocery = await import("@/lib/supabase/grocery");

  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const admin = createClient(url, service, options);
  const email = `two-phones-${Date.now()}@example.test`;
  const password = crypto.randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  try {
    // Signed in like a person, so the database's own access rules apply.
    const phone = async () => {
      const client = createClient(url, anon, options);
      const { error: signInError } = await client.auth.signInWithPassword({ email, password });
      if (signInError) throw signInError;
      return client;
    };
    const results = await runConcurrentChanges({
      phones: [await phone(), await phone()],
      userId: data.user.id,
      grocery,
      rounds: Number(process.env.ROUNDS ?? 20),
    });
    if (reportConcurrentChanges(results)) process.exitCode = 1;
  } finally {
    await admin.auth.admin.deleteUser(data.user.id);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
