import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/shared/JsonLd";
import { AppBar } from "@/components/shared/AppBar";
import { Logo } from "@/components/shared/Logo";
import {
  findRecipe,
  formatAmount,
  pageDescription,
  RECIPES,
  RECIPES_PATH,
  relatedRecipes,
} from "@/content/recipes";
import { TRIAL_DAYS } from "@/lib/billing/access";
import { FOUNDER, FOUNDER_BYLINE } from "@/lib/founder";
import { ogImages } from "@/lib/seo/openGraph";
import { recipeSchema } from "@/lib/seo/structuredData";

type Props = { params: Promise<{ slug: string }> };

const PORTIONS = [1, 2, 4] as const;
/** UK adult maximum, and the share of it in one portion worth pointing out. */
const SALT_MAX_G = 6;
const SALT_HIGH_G = 2;

const h2 = "text-xl font-semibold text-[var(--text-primary)]";
const cell = "border-b border-[var(--border-subtle)] py-2 text-left align-top";

export const dynamicParams = false;

export function generateStaticParams() {
  return RECIPES.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = findRecipe((await params).slug);
  if (!r) return {};
  const title = `${r.title} (${r.nutrition.protein} g protein)`;
  const description = pageDescription(r);
  const url = `https://bitesync.io${RECIPES_PATH}/${r.slug}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "article", title, description, url, images: ogImages(title) },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function RecipePage({ params }: Props) {
  const r = findRecipe((await params).slug);
  if (!r) notFound();
  const n = r.nutrition;
  const facts: [string, string][] = [
    ["Calories", `${n.kcal} kcal`],
    ["Protein", `${n.protein} g`],
    ["Carbohydrate", `${n.carbs} g`],
    ["Fat", `${n.fat} g`],
    ["Saturated fat", `${n.saturatedFat} g`],
    ["Fibre", `${n.fibre} g`],
    ["Salt", `${n.salt} g`],
    ["Iron", `${n.iron} mg`],
    ["Calcium", `${n.calcium} mg`],
  ];

  return (
    <div className="min-h-screen bg-[var(--surface-card)]">
      <JsonLd data={recipeSchema(r)} />
      <header className="border-b border-[var(--border-subtle)] px-4 py-4">
        <Logo size="sm" href="/" />
      </header>
      <main className="mx-auto max-w-2xl px-4 py-12">
        <Link href={RECIPES_PATH} className="text-sm font-medium text-[var(--brand-primary)] hover:underline">
          High-protein recipes
        </Link>
        <h1 className="mt-2 text-3xl font-bold text-[var(--text-primary)]">{r.title}</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          {r.meal}
          {r.vegan ? " · Vegan" : r.vegetarian ? " · Vegetarian" : ""} · Reviewed by{" "}
          <Link href={FOUNDER.path} className="font-medium text-[var(--text-link)] hover:underline">
            {FOUNDER_BYLINE}
          </Link>
        </p>
        <p className="mt-6 leading-relaxed text-[var(--text-secondary)]">
          <strong className="text-[var(--text-primary)]">
            One portion has {n.protein} g of protein and {n.kcal} kcal.
          </strong>{" "}
          {r.intro}
        </p>
        <p className="mt-3 text-sm text-[var(--text-muted)]">
          About {r.prepMinutes} minutes to prepare
          {r.cookMinutes ? `, ${r.cookMinutes} minutes to cook` : ", no cooking"}
        </p>

        <section aria-labelledby="ingredients" className="mt-10">
          <h2 id="ingredients" className={h2}>
            Ingredients
          </h2>
          <table className="mt-3 w-full text-sm text-[var(--text-secondary)]">
            <thead>
              <tr className="text-[var(--text-primary)]">
                <th scope="col" className={`${cell} pr-3 font-semibold`}>
                  Portions
                </th>
                {PORTIONS.map((p) => (
                  <th key={p} scope="col" className={`${cell} whitespace-nowrap pl-3 text-right font-semibold`}>
                    {p}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {r.ingredients.map((i) => (
                <tr key={i.name}>
                  <th scope="row" className={`${cell} pr-3 font-normal first-letter:uppercase`}>
                    {i.plural ?? i.name}
                  </th>
                  {PORTIONS.map((p) => (
                    <td key={p} className={`${cell} whitespace-nowrap pl-3 text-right`}>
                      {formatAmount(i, p)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-sm text-[var(--text-muted)]">
            Meat, fish and potatoes are raw weights. Rice, pasta, noodles, oats and lentils are dry weights unless it
            says cooked.
          </p>
        </section>

        <section aria-labelledby="method" className="mt-10">
          <h2 id="method" className={h2}>
            Method
          </h2>
          <ol className="mt-3 list-decimal space-y-3 pl-5 leading-relaxed text-[var(--text-secondary)]">
            {r.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="nutrition" className="mt-10">
          <h2 id="nutrition" className={h2}>
            Nutrition per portion
          </h2>
          <table className="mt-3 w-full text-sm text-[var(--text-secondary)]">
            <tbody>
              {facts.map(([label, value]) => (
                <tr key={label}>
                  <th scope="row" className={`${cell} font-normal`}>
                    {label}
                  </th>
                  <td className={`${cell} text-right font-medium text-[var(--text-primary)]`}>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {n.salt >= SALT_HIGH_G ? (
            <p className="mt-3 text-sm text-[var(--text-secondary)]">
              <strong className="text-[var(--text-primary)]">Watch the salt:</strong> a portion has {n.salt} g, and adults
              should have no more than {SALT_MAX_G} g a day.
            </p>
          ) : null}
          <p className="mt-3 text-sm text-[var(--text-muted)]">
            Calculated by BiteSync from the ingredients, before any salt you add. Brands vary.
          </p>
        </section>

        <section aria-labelledby="tips" className="mt-10">
          <h2 id="tips" className={h2}>
            Storing and swaps
          </h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 leading-relaxed text-[var(--text-secondary)]">
            <li>{r.keep}</li>
            <li>{r.tip}</li>
            <li>Contains: {r.contains.join(", ")}. Check labels for other allergens.</li>
          </ul>
        </section>

        <section data-app-cta="end" className="mt-12 border-t border-[var(--border-subtle)] pt-8">
          <h2 className={h2}>Want this in a week that hits your numbers?</h2>
          <p className="mt-2 leading-relaxed text-[var(--text-secondary)]">
            BiteSync plans your whole week to your own calories and protein, then writes one shopping list for it. This
            recipe is part of our{" "}
            <Link href={`/blog/${r.article}`} className="font-medium text-[var(--text-link)] hover:underline">
              7-day example plan
            </Link>
            .
          </p>
          <Link
            href="/signup"
            className="mt-5 inline-flex rounded-xl bg-[var(--btn-primary-bg)] px-5 py-2.5 text-sm font-medium text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)]"
          >
            Try BiteSync free for {TRIAL_DAYS} days
          </Link>
        </section>

        <nav aria-labelledby="more-recipes" className="mt-12">
          <h2 id="more-recipes" className="text-lg font-semibold text-[var(--text-primary)]">
            More high-protein recipes
          </h2>
          <ul className="mt-3 space-y-3">
            {relatedRecipes(r).map((x) => (
              <li key={x.slug}>
                <Link
                  href={`${RECIPES_PATH}/${x.slug}`}
                  className="font-medium text-[var(--text-primary)] hover:text-[var(--brand-primary)] hover:underline"
                >
                  {x.title}
                </Link>
                <span className="block text-sm text-[var(--text-muted)]">
                  {x.nutrition.protein} g protein · {x.nutrition.kcal} kcal
                </span>
              </li>
            ))}
          </ul>
        </nav>
        <p className="mt-10 text-sm text-[var(--text-muted)]">
          These recipes are for healthy adults. If you have kidney disease, are pregnant, or have been given a special diet,
          check with your doctor or a dietitian first.
        </p>
      </main>
      <AppBar />
    </div>
  );
}
