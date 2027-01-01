"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { ArticleCtaLink } from "@/components/blog/ArticleCtaLink";
import { HomeCtaLink } from "@/components/landing/home/HomeCtaLink";
import { AppStoreBadge } from "@/components/shared/AppStoreBadge";
import { APP_STORE_URL } from "@/lib/appStore";
import { TRIAL_DAYS } from "@/lib/billing/access";
import { isNativeAppUserAgent } from "@/lib/native/app";

/** Closing the bar lasts for the visit. In memory only, so nothing is stored on the device. */
let closedThisVisit = false;

/** How far down a page with no "start" marker has to be scrolled first. */
const SCROLL_BEFORE_SHOWING = 400;

/**
 * "Try it free" and the App Store badge, kept at the bottom of the screen
 * while someone reads. A page marks its own buttons: the bar appears once
 * data-app-cta="start" has scrolled off the top, and goes again from
 * data-app-cta="end" on. That way the same buttons never show twice (Apple
 * asks for one badge per layout) and the foot of the page isn't covered.
 */
export function AppBar() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (closedThisVisit || isNativeAppUserAgent(navigator.userAgent)) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const start = document.querySelector('[data-app-cta="start"]');
      const end = document.querySelector('[data-app-cta="end"]');
      const started = start ? start.getBoundingClientRect().bottom < 0 : window.scrollY > SCROLL_BEFORE_SHOWING;
      const ended = end ? end.getBoundingClientRect().top < window.innerHeight : false;
      setVisible(!closedThisVisit && started && !ended);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [pathname]);

  if (!visible) return null;

  const link = (cta: "signup" | "app_store", href: string, className: string, children: ReactNode) =>
    pathname === "/" ? (
      <HomeCtaLink cta={`${cta}_bar`} href={href} className={className}>
        {children}
      </HomeCtaLink>
    ) : (
      <ArticleCtaLink cta={cta} place="bar" href={href} className={className}>
        {children}
      </ArticleCtaLink>
    );

  return (
    <aside
      aria-label="Get BiteSync"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-default)] bg-[var(--surface-card)] pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_20px_rgba(0,0,0,0.08)] print:hidden"
    >
      <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-2">
        <Image
          src="/bitesync-icon-sm.png"
          alt=""
          width={141}
          height={144}
          className="hidden h-10 w-10 shrink-0 rounded-xl bg-white object-contain p-1 min-[390px]:block"
        />
        <p className="hidden min-w-0 flex-1 text-sm leading-snug text-[var(--text-secondary)] sm:block">
          <strong className="block font-semibold text-[var(--text-primary)]">Your week of meals, planned for you</strong>
          {TRIAL_DAYS} days free. No card needed.
        </p>
        {link(
          "signup",
          "/signup",
          "inline-flex min-h-11 items-center justify-center whitespace-nowrap rounded-xl bg-[var(--btn-primary-bg)] px-4 text-sm font-semibold text-[var(--btn-primary-text)] transition-colors hover:bg-[var(--btn-primary-hover)]",
          "Try it free",
        )}
        {link("app_store", APP_STORE_URL, "inline-flex shrink-0 rounded-lg py-0.5", <AppStoreBadge height={40} />)}
        <button
          type="button"
          aria-label="Hide this bar"
          onClick={() => {
            closedThisVisit = true;
            setVisible(false);
          }}
          className="-mr-2 ml-auto inline-flex h-11 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)]"
        >
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
    </aside>
  );
}
