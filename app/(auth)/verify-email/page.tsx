import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { Logo } from "@/components/shared/Logo";
import { AuthSubmitButton } from "@/components/shared/AuthSubmitButton";
import {
  confirmWithCode,
  resendConfirmationEmail,
  signOutFromVerifyEmail,
} from "@/app/(auth)/verify-email/actions";
import { isEmailConfirmed } from "@/lib/auth/emailVerification";
import { isNativeAppUserAgent } from "@/lib/native/app";
import { createClient } from "@/lib/supabase/server";
import { ds } from "@/lib/ui/classes";
import { redirect } from "next/navigation";

// Nothing here for search results or answer engines to quote.
export const metadata: Metadata = {
  title: "Confirm your email",
  robots: { index: false, follow: true },
};

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; error?: string; sent?: string }>;
}) {
  const { email: emailParam, error, sent } = await searchParams;
  const supabase = await createClient();
  const [
    {
      data: { user },
    },
    requestHeaders,
  ] = await Promise.all([supabase.auth.getUser(), headers()]);

  if (user && isEmailConfirmed(user)) {
    redirect("/today");
  }

  const email = (emailParam ?? user?.email ?? "").trim();
  const inNativeApp = isNativeAppUserAgent(requestHeaders.get("user-agent"));

  // Each form needs the email. Usually it's known and hidden; if someone lands
  // here without it, each form gets its own field (ids must differ).
  const emailField = (id: string) =>
    email ? (
      <input type="hidden" name="email" value={email} />
    ) : (
      <div>
        <label
          htmlFor={id}
          className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
        >
          Email you signed up with
        </label>
        <input
          id={id}
          type="email"
          name="email"
          required
          placeholder="you@example.com"
          autoComplete="email"
          className="h-11 w-full rounded-md border border-[var(--border-default)] px-3 text-sm"
        />
      </div>
    );

  return (
    <main className="mx-auto flex min-h-screen w-full flex-col justify-center px-6">
      <div className="mx-auto w-full max-w-md space-y-6 rounded-xl border border-[var(--border-default)] bg-[var(--surface-card)] p-6 shadow-sm">
        <div className="space-y-2 text-center">
          <Logo size="sm" href="/" className="mx-auto" />
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">
            Confirm your email
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            We sent a 6-digit code
            {email ? (
              <>
                {" "}
                to{" "}
                <span className="font-semibold text-[var(--text-primary)]">
                  {email}
                </span>
              </>
            ) : null}
            . Type it below to start using BiteSync.
          </p>
        </div>

        {sent ? (
          <p className={`rounded-md px-3 py-2 text-sm ${ds.successCallout}`}>
            We sent a new code. Use the newest email: earlier codes stop
            working.
          </p>
        ) : null}

        {error ? (
          <p
            role="alert"
            className={`rounded-md px-3 py-2 text-sm ${ds.warnCallout}`}
          >
            {error}
          </p>
        ) : null}

        <form action={confirmWithCode} className="space-y-3">
          {emailField("verify-email")}
          <div>
            <label
              htmlFor="verify-code"
              className="mb-1.5 block text-xs font-semibold text-[var(--text-muted)]"
            >
              Code from the email
            </label>
            {/* one-time-code lets iPhone offer the code from Mail above the keyboard. */}
            <input
              id="verify-code"
              name="code"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={12}
              placeholder="123456"
              className="h-14 w-full rounded-md border border-[var(--border-default)] px-3 text-center font-mono text-2xl tracking-[0.3em] placeholder:text-[var(--text-muted)] placeholder:opacity-40"
            />
          </div>
          <AuthSubmitButton label="Confirm email" pendingLabel="Checking..." />
          <p className="text-center text-xs leading-relaxed text-[var(--text-muted)]">
            {inNativeApp
              ? "The email also has a link, but it opens Safari. Typing the code keeps you in the app."
              : "Or tap the link in the same email."}
          </p>
        </form>

        <div className="h-px bg-[var(--border-subtle)]" />

        <form action={resendConfirmationEmail} className="space-y-2">
          {emailField("resend-email")}
          <p className="text-center text-sm text-[var(--text-secondary)]">
            No email? Check your spam folder first.
          </p>
          <AuthSubmitButton
            label="Send a new code"
            pendingLabel="Sending..."
            className={`${ds.secondaryBtn} h-11 w-full disabled:cursor-not-allowed disabled:opacity-70`}
          />
          <p className="text-center text-xs text-[var(--text-muted)]">
            You can ask for a new code once a minute.
          </p>
        </form>

        {user ? (
          <form action={signOutFromVerifyEmail}>
            <button
              type="submit"
              className="w-full text-center text-sm font-medium text-[var(--text-link)] hover:underline"
            >
              Sign out and use a different email
            </button>
          </form>
        ) : (
          <div className="space-y-1 text-center text-sm text-[var(--text-secondary)]">
            <p>
              Wrong email?{" "}
              <Link
                href="/signup"
                className="font-medium text-[var(--brand-sage)]"
              >
                Sign up again
              </Link>
            </p>
            <p>
              Already confirmed?{" "}
              <Link
                href="/login"
                className="font-medium text-[var(--brand-sage)]"
              >
                Sign in
              </Link>
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
