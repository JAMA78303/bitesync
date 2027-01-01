import Image from "next/image";
import { ArticleCtaLink } from "@/components/blog/ArticleCtaLink";
import { AppStoreBadge } from "@/components/shared/AppStoreBadge";
import { APP_STORE_URL } from "@/lib/appStore";
import { TRIAL_DAYS } from "@/lib/billing/access";

/**
 * What BiteSync is, and the two ways to start, near the top of every article.
 * lib/mdx/remark-app-box.mjs puts it before the first section, because the
 * only button used to sit below the FAQ and the list of other articles.
 */
export function ArticleAppBox() {
  return (
    <aside
      aria-label="About BiteSync"
      data-app-cta="start"
      className="mt-8 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-muted)] p-5"
    >
      <div className="flex items-start gap-3.5">
        <Image
          src="/bitesync-icon-sm.png"
          alt=""
          width={141}
          height={144}
          className="h-11 w-11 shrink-0 rounded-xl bg-white object-contain p-1"
        />
        <div>
          <p className="text-lg font-bold leading-snug text-[var(--text-primary)]">
            BiteSync plans your week of meals for you
          </p>
          <p className="mt-1 text-sm leading-relaxed text-[var(--text-secondary)]">
            To your calories and protein, with one shopping list. Built by a dietitian.
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <ArticleCtaLink
          cta="signup"
          place="box"
          href="/signup"
          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[var(--btn-primary-bg)] px-4 text-sm font-semibold text-[var(--btn-primary-text)] transition-colors hover:bg-[var(--btn-primary-hover)]"
        >
          Try it free
        </ArticleCtaLink>
        <ArticleCtaLink cta="app_store" place="box" href={APP_STORE_URL} className="inline-flex rounded-lg">
          <AppStoreBadge />
        </ArticleCtaLink>
      </div>
      <p className="mt-3 text-xs text-[var(--text-muted)]">{TRIAL_DAYS} days free. No card needed.</p>
    </aside>
  );
}
