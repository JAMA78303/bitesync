/**
 * What happened to a week's grocery list after its plan changed.
 *
 * updated: the list changed to match. unchanged: it already did. none: this
 * week has no list, so there was nothing to do. failed: it may be out of step.
 */
export type GrocerySync = "updated" | "unchanged" | "none" | "failed";

/** One line for the message after a plan change, or "" when there's nothing to say. */
export function groceryNote(sync: GrocerySync | null | undefined): string {
  if (sync === "updated") return "Your grocery list is updated to match.";
  if (sync === "failed") return "Your grocery list couldn't be updated. Open it and tap Edit list to make it again.";
  return "";
}

/** Several weeks' results as one: a failure matters most, then a change. */
export function worstSync(results: Iterable<GrocerySync>): GrocerySync {
  const all = [...results];
  return (["failed", "updated", "unchanged"] as const).find((s) => all.includes(s)) ?? "none";
}
