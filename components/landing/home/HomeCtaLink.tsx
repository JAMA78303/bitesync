"use client";

import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import { trackHomeCtaClicked } from "@/lib/analytics/events";
import { visitSource } from "@/lib/analytics/visitSource";

/**
 * A homepage link to sign-up (or the calculator) that records the tap.
 * Mounting also notes where the visit came from, while the landing URL
 * (with its utm tags) is still in the address bar, so the sign-up page can
 * report the same source after the in-app navigation.
 */
export function HomeCtaLink({
  cta,
  href,
  className,
  children,
}: {
  cta: string;
  href: string;
  className?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    visitSource();
  }, []);

  return (
    <Link className={className} href={href} onClick={() => trackHomeCtaClicked(cta, visitSource())}>
      {children}
    </Link>
  );
}
