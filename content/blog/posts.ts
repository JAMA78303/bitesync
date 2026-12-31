import type { ComponentType } from "react";

export type PostMeta = {
  /** The headline on the page. */
  title: string;
  /**
   * Optional shorter title for search results, when `title` is too long for
   * them: Bing and Google cut titles at about 60–70 characters. See
   * searchResultTitle in app/blog/[slug]/page.tsx.
   */
  seoTitle?: string;
  /**
   * One or two sentences; becomes the meta description and the index blurb.
   * Keep it under 160 characters, or search results cut it off.
   */
  description: string;
  category: string;
  /** ISO date. Answer engines weight recency; keep dateModified honest. */
  datePublished: string;
  dateModified: string;
  /**
   * Set only on posts the founder actually read and approved before
   * publishing. Shown as "Reviewed by …" and in the page's structured data;
   * never inferred.
   */
  reviewedBy?: "founder";
};

export type Post = PostMeta & { slug: string };

/**
 * Optional `export const faq` in a post: questions people ask, rendered after
 * the post and as FAQPage JSON-LD, which answer engines quote directly.
 * Answers are plain text.
 */
export type PostFaq = readonly { q: string; a: string }[];

/**
 * Adding a post: create content/blog/<slug>.mdx with an exported `meta`, then
 * add the slug here. The route's static params, the sitemap and the index page
 * all derive from this list, so there is exactly one place a post can be
 * forgotten — and the type check catches a slug with no file behind it.
 */
export const POST_SLUGS = [
  "meal-planners-micronutrient-gaps",
  "thermic-effect-of-protein",
  "meal-planning-reduce-food-waste",
  "raw-or-cooked-weight",
  "does-meal-planning-help",
  "mealime-alternatives",
  "bitesync-vs-myfitnesspal",
  "bitesync-vs-eat-this-much",
  "best-meal-planner-apps-macros",
  "bitesync-vs-cronometer",
  "bitesync-vs-macrofactor",
  "bitesync-vs-samsung-food",
  "how-much-protein-do-you-need",
  "how-many-calories-to-lose-weight",
  "eat-this-much-alternatives",
  "meal-planner-vitamin-mineral-checks",
  "meal-planner-own-recipes-macros",
  "how-much-fibre-do-you-need",
  "high-protein-vegetarian-meal-plan",
  "meal-planner-apps-shopping-list",
  "paprika-alternatives",
  "myfitnesspal-alternatives",
  "how-much-salt-per-day",
  "protein-for-strength-training",
  "high-protein-meal-plan",
  "bitesync-vs-lifesum",
  "chatgpt-meal-plan-accuracy",
  "1800-calorie-high-protein-meal-plan",
  "best-meal-planning-app",
  "healthy-weekly-shopping-list",
  "how-much-iron-do-you-need",
] as const;

export type PostSlug = (typeof POST_SLUGS)[number];

export function isPostSlug(slug: string): slug is PostSlug {
  return (POST_SLUGS as readonly string[]).includes(slug);
}

export async function loadPost(
  slug: PostSlug,
): Promise<{ meta: PostMeta; Content: ComponentType; faq: PostFaq }> {
  // The static "./" prefix and ".mdx" suffix let the bundler enumerate the
  // directory at build time; isPostSlug keeps the variable part closed.
  const mod = (await import(`./${slug}.mdx`)) as { meta: PostMeta; default: ComponentType; faq?: PostFaq };
  return { meta: mod.meta, Content: mod.default, faq: mod.faq ?? [] };
}

/** Every post, newest first. */
export async function loadAllPosts(): Promise<Post[]> {
  const posts = await Promise.all(
    POST_SLUGS.map(async (slug) => ({ slug, ...(await loadPost(slug)).meta })),
  );
  return posts.sort((a, b) => b.datePublished.localeCompare(a.datePublished));
}
