import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Logo } from "@/components/shared/Logo";
import { AppBar } from "@/components/shared/AppBar";
import { JsonLd } from "@/components/shared/JsonLd";
import { ArticleCtaLink } from "@/components/blog/ArticleCtaLink";
import { FOUNDER, FOUNDER_BYLINE } from "@/lib/founder";
import { blogPostingSchema, faqPageSchema } from "@/lib/seo/structuredData";
import { isPostSlug, loadAllPosts, loadPost, POST_SLUGS } from "@/content/blog/posts";
import { pickRelatedPosts } from "@/lib/blog/relatedPosts";
import { TRIAL_DAYS } from "@/lib/billing/access";
import { ogImages } from "@/lib/seo/openGraph";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return POST_SLUGS.map((slug) => ({ slug }));
}

// Each post used to ship under the site-wide title and description, so a
// search result for a post read as the homepage. The page-level metadata is
// what an answer engine quotes as the source; it has to describe the post.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  if (!isPostSlug(slug)) return {};
  const { meta } = await loadPost(slug);
  return {
    title: searchResultTitle(meta),
    description: meta.description,
    alternates: { canonical: `https://bitesync.io/blog/${slug}` },
    // A page's own openGraph replaces the root one rather than merging, so
    // the image and the Twitter card have to be restated or previews go blank.
    openGraph: {
      type: "article",
      title: meta.title,
      description: meta.description,
      publishedTime: meta.datePublished,
      modifiedTime: meta.dateModified,
      url: `https://bitesync.io/blog/${slug}`,
      images: ogImages(meta.title),
    },
    twitter: { card: "summary_large_image", title: meta.title, description: meta.description },
  };
}

/**
 * The <title> search engines show: the shorter seoTitle when a post has one,
 * and " | BiteSync" added (by the root layout's template) only when the title
 * doesn't already say BiteSync. Link previews keep the full headline.
 */
function searchResultTitle(meta: { title: string; seoTitle?: string }): Metadata["title"] {
  const title = meta.seoTitle ?? meta.title;
  return /bitesync/i.test(title) ? { absolute: title } : title;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default async function BlogPostPage({ params }: Props) {
  const { slug } = await params;
  if (!isPostSlug(slug)) notFound();
  const [{ meta, Content, faq }, allPosts] = await Promise.all([loadPost(slug), loadAllPosts()]);
  const related = pickRelatedPosts(allPosts, slug);

  return (
    <div className="min-h-screen bg-[var(--surface-card)]">
      <JsonLd data={blogPostingSchema({ slug, ...meta })} />
      {faq.length ? <JsonLd data={faqPageSchema(faq)} /> : null}
      <header className="border-b border-[var(--border-subtle)] px-4 py-4">
        <Logo size="sm" href="/" />
      </header>
      <article className="mx-auto max-w-2xl px-4 py-12">
        <p className="text-sm font-medium text-[var(--brand-primary)]">{meta.category}</p>
        <h1 className="mt-2 text-3xl font-bold text-[var(--text-primary)]">{meta.title}</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          <time dateTime={meta.datePublished}>{formatDate(meta.datePublished)}</time>
          {meta.dateModified !== meta.datePublished ? (
            <>
              {" · Updated "}
              <time dateTime={meta.dateModified}>{formatDate(meta.dateModified)}</time>
            </>
          ) : null}
          {meta.reviewedBy === "founder" ? (
            <>
              {" · Reviewed by "}
              <Link href={FOUNDER.path} className="font-medium text-[var(--text-link)] hover:underline">
                {FOUNDER_BYLINE}
              </Link>
            </>
          ) : null}
        </p>
        <div className="mt-6">
          <Content />
        </div>
        {faq.length ? (
          <section aria-labelledby="faq" className="mt-10">
            <h2 id="faq" className="text-xl font-semibold text-[var(--text-primary)]">
              Questions people ask
            </h2>
            <dl className="mt-4 space-y-5">
              {faq.map((item) => (
                <div key={item.q}>
                  <dt className="font-medium text-[var(--text-primary)]">{item.q}</dt>
                  <dd className="mt-1 text-[var(--text-secondary)]">{item.a}</dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}
        {related.length ? (
          <nav aria-labelledby="more-articles" className="mt-12 border-t border-[var(--border-subtle)] pt-8">
            <h2 id="more-articles" className="text-lg font-semibold text-[var(--text-primary)]">
              More articles
            </h2>
            <ul className="mt-4 space-y-4">
              {related.map((post) => (
                <li key={post.slug}>
                  <p className="text-xs font-medium text-[var(--brand-primary)]">{post.category}</p>
                  <Link
                    href={`/blog/${post.slug}`}
                    className="font-medium text-[var(--text-primary)] hover:text-[var(--brand-primary)] hover:underline"
                  >
                    {post.title}
                  </Link>
                  <p className="mt-1 text-sm text-[var(--text-muted)]">{post.description}</p>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        <div data-app-cta="end" className="mt-10">
          <ArticleCtaLink
            cta="signup"
            place="end"
            href="/signup"
            className="inline-flex rounded-xl bg-[var(--btn-primary-bg)] px-5 py-2.5 text-sm font-medium text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)]"
          >
            Try BiteSync free for {TRIAL_DAYS} days
          </ArticleCtaLink>
        </div>
        <p className="mt-6 flex gap-4">
          <Link href="/blog" className="text-sm text-[var(--text-muted)] hover:text-[var(--brand-primary)]">
            ← All posts
          </Link>
          <Link href="/" className="text-sm text-[var(--text-muted)] hover:text-[var(--brand-primary)]">
            Home
          </Link>
        </p>
      </article>
      <AppBar />
    </div>
  );
}
