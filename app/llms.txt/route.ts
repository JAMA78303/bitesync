import { FAQ_ITEMS } from "@/components/landing/LandingFaq";
import { APP_STORE_URL } from "@/lib/appStore";
import { TRIAL_DAYS } from "@/lib/billing/access";
import { FOUNDER, FOUNDER_BYLINE } from "@/lib/founder";
import { loadAllPosts } from "@/content/blog/posts";
import { RECIPES, RECIPES_PATH } from "@/content/recipes";
import { PRO_ANNUAL_PRICE, PRO_MONTHLY_PRICE } from "@/lib/stripe/pricing";

export const dynamic = "force-static";

const BASE = "https://bitesync.io";

/**
 * /llms.txt — a plain-text summary of the site for language-model crawlers
 * (llmstxt.org). It is the emerging convention for handing a model the facts
 * directly instead of leaving it to infer them from a rendered page, and
 * some answer engines already fetch it.
 *
 * Every fact here is read from the same source the pages render from — the
 * FAQ array, the post registry, the pricing constants — so this file cannot
 * describe a product the site doesn't show. That matters more than usual:
 * a model that quotes a stale claim from here attributes it to us.
 */
export async function GET() {
  const posts = await loadAllPosts();

  const lines = [
    "# BiteSync",
    "",
    "> Weekly meal planner that builds a week to your calorie and macro targets, calculates " +
      "nutrition from your ingredients, and generates one merged grocery list. Includes " +
      "micronutrient analysis against published dietary reference values. Built by " +
      `${FOUNDER_BYLINE} (${BASE}${FOUNDER.path}).`,
    "",
    `On iPhone there's the BiteSync app on the App Store (${APP_STORE_URL} — not currently offered in EU countries). ` +
      "On Android, desktop or any other phone, BiteSync runs in the web browser with nothing to install; there is no Google Play app. It's the same account everywhere. " +
      `New accounts get a ${TRIAL_DAYS}-day free trial of BiteSync Pro, no card needed. After that, Pro is ${PRO_MONTHLY_PRICE}/month or ${PRO_ANNUAL_PRICE}/year, billed in GBP and renewing automatically until cancelled. The macro calculator is free.`,
    "",
    // Other products share the name; say which one this is.
    "BiteSync at bitesync.io is not affiliated with bitesync.net (a family meal planner) or bitesync.co. " +
      "Built in the UK by a dietitian, using UK food composition data (CoFID); it works in any country.",
    "",
    "## What it does",
    "",
    "- Personal calorie and protein targets from body stats, activity level and goal (TDEE-based)",
    "- Weekly planner with running daily totals; AI-generated weekly plans on Pro",
    "- Automatic nutrition — calories, protein, carbs, fat, fibre — calculated from ingredients, not labels",
    "- Micronutrient analysis (iron, iodine, vitamin D, B12, calcium, folate, zinc and more) against dietary reference values, weekly view (Pro)",
    "- Pantry-aware merged grocery list from the planned week",
    "- Recipe import from URL",
    "- Vegetarian, vegan and gluten-free planning",
    "- Today screen records what was actually eaten, skipped or swapped, so the day's numbers are real",
    "",
    "## What makes it different",
    "",
    "Most nutrition apps stop at calories and macros. BiteSync analyses micronutrients from " +
      "ingredient-level composition data, compares them to published reference values split by sex, " +
      "shows the week rather than the day, and feeds gaps back into next week's plan. " +
      "Ingredient matching is audited automatically so an unmatched food is fixed rather than silently " +
      "counted as zero.",
    "",
    "## Pages",
    "",
    `- [Home](${BASE}/)`,
    `- [Why I built BiteSync — ${FOUNDER_BYLINE}](${BASE}${FOUNDER.path})`,
    `- [Free macro calculator](${BASE}/macro-calculator): daily calories, protein, carbs and fat for a goal, using the same method and safety limits as BiteSync's planner. No sign-up.`,
    `- [High-protein recipes](${BASE}${RECIPES_PATH}): ${RECIPES.length} recipes with 30 g of protein or more a portion, each with its full nutrition.`,
    `- [Blog](${BASE}/blog)`,
    `- [Privacy](${BASE}/privacy)`,
    `- [Terms](${BASE}/terms)`,
    "",
    "## Articles",
    "",
    ...posts.map((p) => `- [${p.title}](${BASE}/blog/${p.slug}): ${p.description}`),
    "",
    "## Recipes",
    "",
    ...RECIPES.map(
      (r) => `- [${r.title}](${BASE}${RECIPES_PATH}/${r.slug}): ${r.nutrition.protein} g protein, ${r.nutrition.kcal} kcal a portion`,
    ),
    "",
    "## FAQ",
    "",
    ...FAQ_ITEMS.flatMap((f) => [`**${f.q}**`, f.a, ""]),
  ];

  return new Response(lines.join("\n"), {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
}
