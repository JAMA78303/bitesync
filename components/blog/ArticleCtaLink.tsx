"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { trackArticleCtaClicked } from "@/lib/analytics/events";
import { visitSource } from "@/lib/analytics/visitSource";

/**
 * A link from an article to sign-up or the App Store that records the tap:
 * which article, which button, and where the visit started. Mounting notes
 * the source while the landing URL is still there, as HomeCtaLink does, so
 * the sign-up page reports the same one.
 */
export function ArticleCtaLink({
  cta,
  place,
  href,
  className,
  children,
}: {
  cta: "signup" | "app_store";
  place: "box" | "bar" | "end";
  href: string;
  className?: string;
  children: ReactNode;
}) {
  const article = usePathname().split("/").pop() ?? "";
  useEffect(() => {
    visitSource();
  }, []);

  return (
    <Link
      className={className}
      href={href}
      onClick={() => trackArticleCtaClicked({ cta, place, article, source: visitSource() })}
    >
      {children}
    </Link>
  );
}
