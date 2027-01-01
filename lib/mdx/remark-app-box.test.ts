import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { POST_SLUGS } from "../../content/blog/posts";

// Both are ES modules, which this CommonJS test can only load with import().
void (async () => {
  const { compile } = await import("@mdx-js/mdx");
  const { default: remarkGfm } = await import("remark-gfm");
  const { default: remarkAppBox } = await import("./remark-app-box.mjs");

  const build = async (source: string) =>
    String(await compile(source, { jsx: true, remarkPlugins: [remarkGfm, remarkAppBox] }));
  const boxes = (out: string) => out.match(/<ArticleAppBox\b/g)?.length ?? 0;

  // Once, after the opening and before the first section.
  const plain = await build("Short answer.\n\n## One\n\nText.\n\n## Two\n");
  assert.equal(boxes(plain), 1);
  assert.ok(plain.indexOf("Short answer.") < plain.indexOf("<ArticleAppBox"));
  assert.ok(plain.indexOf("<ArticleAppBox") < plain.indexOf("One"));
  // A post that places it itself keeps its own.
  const own = await build("Short answer.\n\n## One\n\n<ArticleAppBox />\n\n## Two\n");
  assert.equal(boxes(own), 1);
  assert.ok(own.indexOf("One") < own.indexOf("<ArticleAppBox"));
  // No sections: after the text.
  const short = await build("Just a paragraph.\n");
  assert.equal(boxes(short), 1);
  assert.ok(short.indexOf("Just a paragraph.") < short.indexOf("<ArticleAppBox"));

  // Every real post has exactly one.
  for (const slug of POST_SLUGS) {
    const source = readFileSync(join(__dirname, "../../content/blog", `${slug}.mdx`), "utf8");
    assert.equal(boxes(await build(source)), 1, `${slug} should have one app box`);
  }

  console.log(`remark-app-box: ${POST_SLUGS.length} posts, one box each`);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
