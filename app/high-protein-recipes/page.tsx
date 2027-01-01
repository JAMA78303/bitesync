import type { Metadata } from "next";
import Link from "next/link";
import { AppBar } from "@/components/shared/AppBar";
import { Logo } from "@/components/shared/Logo";
import { MEALS, RECIPES, RECIPES_PATH } from "@/content/recipes";
import { TRIAL_DAYS } from "@/lib/billing/access";
import { FOUNDER, FOUNDER_BYLINE } from "@/lib/founder";
import { ogImages } from "@/lib/seo/openGraph";

const URL = `https://bitesync.io${RECIPES_PATH}`;
const TITLE = `${RECIPES.length} high-protein recipes, 30 g or more a portion`;
const DESCRIPTION =
  "High-protein breakfasts, lunches and dinners from a dietitian, with calories, protein, fibre, iron and salt worked out for every portion. No protein powder.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: URL },
  openGraph: { title: TITLE, description: DESCRIPTION, url: URL, images: ogImages(TITLE) },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export default function RecipesIndexPage() {
  return (
    <div className="min-h-screen bg-[var(--surface-card)]">
      <header className="border-b border-[var(--border-subtle)] px-4 py-4">
        <Logo size="sm" href="/" />
      </header>
      <main className="mx-auto max-w-2xl px-4 py-12">
        <h1 className="text-3xl font-bold text-[var(--text-primary)]">High-protein recipes</h1>
        <p className="mt-3 text-base leading-relaxed text-[var(--text-secondary)]">
          <strong className="text-[var(--text-primary)]">
            {RECIPES.length} recipes with at least 30 g of protein a portion, and no protein powder.
          </strong>{" "}
          The nutrition is calculated from the ingredients, using UK government food tables wherever they cover the food.
        </p>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          Reviewed by{" "}
          <Link href={FOUNDER.path} className="font-medium text-[var(--text-link)] hover:underline">
            {FOUNDER_BYLINE}
          </Link>
        </p>
        {MEALS.map((meal) => (
          <section key={meal} aria-labelledby={meal} className="mt-10">
            <h2 id={meal} className="text-xl font-semibold text-[var(--text-primary)]">
              {meal === "Lunch" ? "Lunches" : `${meal}s`}
            </h2>
            <ul className="mt-2 divide-y divide-[var(--border-subtle)]">
              {RECIPES.filter((r) => r.meal === meal).map((r) => (
                <li key={r.slug}>
                  <Link href={`${RECIPES_PATH}/${r.slug}`} className="group block py-4">
                    <span className="font-medium text-[var(--text-primary)] group-hover:text-[var(--brand-primary)] group-hover:underline">
                      {r.title}
                    </span>
                    <span className="mt-1 block text-sm text-[var(--text-muted)]">
                      {r.nutrition.protein} g protein · {r.nutrition.kcal} kcal
                      {r.vegan ? " · Vegan" : r.vegetarian ? " · Vegetarian" : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <section data-app-cta="end" className="mt-12 border-t border-[var(--border-subtle)] pt-8">
          <h2 className="text-xl font-semibold text-[var(--text-primary)]">Want a whole week of these?</h2>
          <p className="mt-2 leading-relaxed text-[var(--text-secondary)]">
            BiteSync plans your week to your own calories and protein, then writes one shopping list for it.
          </p>
          <Link
            href="/signup"
            className="mt-5 inline-flex rounded-xl bg-[var(--btn-primary-bg)] px-5 py-2.5 text-sm font-medium text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)]"
          >
            Try BiteSync free for {TRIAL_DAYS} days
          </Link>
        </section>
      </main>
      <AppBar />
    </div>
  );
}
