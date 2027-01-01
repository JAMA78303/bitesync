import type { ShoppingLine } from "@/lib/grocery/applyPantryToShoppingList";

/**
 * Keeping a grocery list in step with its plan, without undoing what the
 * person has done to it.
 *
 * - Items they typed in themselves are never changed.
 * - Ticked items stay: they're already in the basket, or the cupboard. If the
 *   plan now needs more, the extra goes on as its own line.
 * - Items they took off the list stay off, for the amount they took off.
 * - Everything else follows the plan: added, changed or removed.
 */
export type GroceryRow = {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  is_checked: boolean | null;
  is_manual: boolean | null;
};

export type GroceryListChanges = {
  add: ShoppingLine[];
  /** Ids of rows the plan no longer needs, or needs in another amount. */
  remove: string[];
};

/** "5 g chicken" is not worth a trip: an extra under 5% of the amount is ignored. */
const WORTH_BUYING = 0.05;

const keyOf = (line: { name: string; unit: string }) =>
  `${line.name.toLowerCase().trim()}::${line.unit.toLowerCase().trim()}`;
const amount = (n: number) => (Number.isFinite(Number(n)) ? Number(n) : 0);
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * What to add to and take off a list so it matches `needed` (the plan's
 * ingredients, after the pantry). `removed` are rows the person deleted since
 * the list was made.
 */
export function groceryListChanges(
  needed: ShoppingLine[],
  rows: GroceryRow[],
  removed: Pick<GroceryRow, "name" | "quantity" | "unit">[] = [],
): GroceryListChanges {
  const covered = new Map<string, number>();
  const cover = (row: Pick<GroceryRow, "name" | "quantity" | "unit">) =>
    covered.set(keyOf(row), (covered.get(keyOf(row)) ?? 0) + amount(row.quantity));
  removed.forEach(cover);

  const open = new Map<string, GroceryRow[]>();
  for (const row of rows) {
    if (row.is_manual) continue;
    if (row.is_checked) cover(row);
    else open.set(keyOf(row), [...(open.get(keyOf(row)) ?? []), row]);
  }

  const changes: GroceryListChanges = { add: [], remove: [] };
  for (const line of needed) {
    const key = keyOf(line);
    const have = covered.get(key) ?? 0;
    const left = round2(amount(line.quantity) - have);
    // With nothing bought yet, list it whatever the amount ("salt, to taste" is 0).
    const buy = have === 0 || left > amount(line.quantity) * WORTH_BUYING;
    const listed = open.get(key) ?? [];
    open.delete(key);

    const same = buy ? listed.find((row) => round2(amount(row.quantity)) === (have === 0 ? round2(amount(line.quantity)) : left)) : undefined;
    changes.remove.push(...listed.filter((row) => row !== same).map((row) => row.id));
    if (buy && !same) changes.add.push({ ...line, quantity: have === 0 ? line.quantity : left });
  }
  // Still open and not needed by any planned meal.
  for (const rowsLeft of open.values()) changes.remove.push(...rowsLeft.map((row) => row.id));
  return changes;
}
