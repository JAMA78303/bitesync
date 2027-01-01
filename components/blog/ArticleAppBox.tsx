import Image from "next/image";
import { Smartphone } from "lucide-react";
import { ArticleCtaLink } from "@/components/blog/ArticleCtaLink";
import { APP_STORE_URL } from "@/lib/appStore";
import { TRIAL_DAYS } from "@/lib/billing/access";

const BUTTON =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors";

/**
 * What BiteSync is, and the two ways to start, near the top of every article.
 * lib/mdx/remark-app-box.mjs puts it before the first section, because the
 * only button used to sit below the FAQ and the list of other articles.
 */
export function ArticleAppBox() {
  return (
    <aside
      aria-label="About BiteSync"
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
      <div className="mt-4 flex flex-wrap gap-2.5">
        <ArticleCtaLink
          cta="signup"
          place="box"
          href="/signup"
          className={`${BUTTON} bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)]`}
        >
          Try it free
        </ArticleCtaLink>
        <ArticleCtaLink
          cta="app_store"
          place="box"
          href={APP_STORE_URL}
          className={`${BUTTON} border border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--text-primary)] hover:border-[var(--brand-action)]`}
        >
          <Smartphone className="h-4 w-4" aria-hidden /> Get the iPhone app
        </ArticleCtaLink>
      </div>
      <p className="mt-3 text-xs text-[var(--text-muted)]">{TRIAL_DAYS} days free. No card needed.</p>
    </aside>
  );
}
