"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { recordAppEvent } from "@/lib/analytics/recordAppEvent";
import {
  confirmationCallbackUrl,
  friendlyCodeError,
  normalizeConfirmationCode,
  VERIFY_EMAIL_PATH,
} from "@/lib/auth/emailVerification";
import { toUserFacingError } from "@/lib/errors/userFacing";
import { isNativeAppUserAgent } from "@/lib/native/app";
import { createClient } from "@/lib/supabase/server";

const RESEND_COOLDOWN_SEC = 60;
const RESEND_COOKIE = "bs_confirm_resend_at";

function verifyEmailUrl(params: Record<string, string>): string {
  const qs = new URLSearchParams(params).toString();
  return qs ? `${VERIFY_EMAIL_PATH}?${qs}` : VERIFY_EMAIL_PATH;
}

export async function resendConfirmationEmail(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  if (!email) {
    redirect(verifyEmailUrl({ error: "Email is required to resend confirmation." }));
  }

  const cookieStore = await cookies();
  const lastRaw = cookieStore.get(RESEND_COOKIE)?.value;
  if (lastRaw) {
    const last = Number.parseInt(lastRaw, 10);
    if (Number.isFinite(last) && Date.now() - last < RESEND_COOLDOWN_SEC * 1000) {
      redirect(
        verifyEmailUrl({
          email,
          error: "Please wait a minute before requesting another confirmation email.",
        }),
      );
    }
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resend({
    type: "signup",
    email,
    options: {
      emailRedirectTo: confirmationCallbackUrl(),
    },
  });

  if (error) {
    redirect(
      verifyEmailUrl({
        email,
        error: toUserFacingError(error, "auth", "signup"),
      }),
    );
  }

  cookieStore.set(RESEND_COOKIE, String(Date.now()), {
    maxAge: RESEND_COOLDOWN_SEC,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });

  redirect(verifyEmailUrl({ email, sent: "1" }));
}

/**
 * Confirm the account with the code from the "Confirm signup" email, and sign
 * in here. In the iPhone app this keeps people in the app: the email's link
 * opens Safari, confirms the account there, and leaves the app signed out on
 * this page. type "email" is the same check the link uses (token_hash, type
 * email in the template), so either works on the same email.
 */
export async function confirmWithCode(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const code = normalizeConfirmationCode(String(formData.get("code") ?? ""));
  if (!email) {
    redirect(verifyEmailUrl({ error: "Enter the email address you signed up with." }));
  }
  if (!code) {
    redirect(verifyEmailUrl({ email, error: "Enter the 6-digit code from the email." }));
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" });
  if (error || !data.user) {
    console.warn("[verify-email] code check failed:", error?.code, error?.status);
    redirect(verifyEmailUrl({ email, error: friendlyCodeError(error ?? {}) }));
  }

  const userAgent = (await headers()).get("user-agent");
  await recordAppEvent({
    name: "email_confirmed",
    props: { method: "code" },
    userId: data.user.id,
    platform: isNativeAppUserAgent(userAgent) ? "ios" : "web",
  });

  // Same destinations as /auth/callback: the first-run wizard unless it's done.
  const { data: profile } = await supabase
    .from("profiles")
    .select("has_completed_onboarding")
    .eq("id", data.user.id)
    .maybeSingle();
  redirect(!profile || profile.has_completed_onboarding === false ? "/onboarding?confirmed=1" : "/today?confirmed=1");
}

export async function signOutFromVerifyEmail() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
