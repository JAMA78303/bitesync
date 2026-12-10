"use client";

import { useEffect } from "react";
import { trackSignupSubmitted, trackSignupViewed } from "@/lib/analytics/events";
import { visitSource } from "@/lib/analytics/visitSource";

/**
 * Records that the sign-up form was shown (or shown again with an error) and
 * when it is sent. With home_cta_clicked this shows where visitors stop:
 * before the button, on the form, or after sending it (an account that never
 * confirms its email is in auth.users). Renders nothing.
 */
export function SignupTracking({ formId, state }: { formId: string; state: "form" | "error" }) {
  useEffect(() => {
    const source = visitSource();
    trackSignupViewed(state, source);
    const form = document.getElementById(formId);
    if (!form) return;
    const onSubmit = () => trackSignupSubmitted(source);
    form.addEventListener("submit", onSubmit);
    return () => form.removeEventListener("submit", onSubmit);
  }, [formId, state]);

  return null;
}
