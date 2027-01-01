/**
 * Puts <ArticleAppBox /> into every blog post, just before its first "## "
 * heading, so a reader meets BiteSync right after the short answer instead of
 * only at the foot of the page. Done here rather than by hand in each .mdx so
 * a new post can't be published without it.
 *
 * A short post with no sections gets it after its last paragraph. A post that
 * places its own <ArticleAppBox /> keeps it where it is. ArticleAppBox itself
 * is registered in mdx-components.tsx.
 */
export default function remarkAppBox() {
  return (tree) => {
    const placed = tree.children.some((n) => n.type === "mdxJsxFlowElement" && n.name === "ArticleAppBox");
    if (placed) return;
    const firstSection = tree.children.findIndex((n) => n.type === "heading" && n.depth === 2);
    tree.children.splice(firstSection === -1 ? tree.children.length : firstSection, 0, {
      type: "mdxJsxFlowElement",
      name: "ArticleAppBox",
      attributes: [],
      children: [],
    });
  };
}
