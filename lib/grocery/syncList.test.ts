import { groceryListChanges, type GroceryRow } from "@/lib/grocery/syncList";

function assertEqual(actual: unknown, expected: unknown, msg: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg}: expected ${e}, got ${a}`);
}

let n = 0;
const row = (name: string, quantity: number, unit = "g", extra: Partial<GroceryRow> = {}): GroceryRow => ({
  id: `${name}-${++n}`,
  name,
  quantity,
  unit,
  is_checked: false,
  is_manual: false,
  ...extra,
});
const need = (name: string, quantity: number, unit = "g") => ({ name, quantity, unit });

// A list that already matches isn't touched.
{
  const rows = [row("Salmon", 300), row("Rice", 150)];
  assertEqual(groceryListChanges([need("salmon", 300), need("Rice", 150)], rows), { add: [], remove: [] }, "no change, whatever the capitals");
}

// A swap: the old meal's food goes, the new one's comes on, shared food changes amount.
{
  const salmon = row("Salmon", 300);
  const rice = row("Rice", 150);
  assertEqual(
    groceryListChanges([need("Chicken breast", 250), need("Rice", 75)], [salmon, rice]),
    { add: [need("Chicken breast", 250), need("Rice", 75)], remove: [rice.id, salmon.id] },
    "follows the plan",
  );
}

// Items people typed in stay, even when the plan is empty or names the same food.
{
  const mine = row("Chicken breast", 1, "pack", { is_manual: true });
  const bin = row("Bin bags", 1, "piece", { is_manual: true, is_checked: true });
  const old = row("Salmon", 300);
  assertEqual(groceryListChanges([], [mine, bin, old]), { add: [], remove: [old.id] }, "clearing the week keeps hand-added items");
  assertEqual(
    groceryListChanges([need("Chicken breast", 200)], [mine]),
    { add: [need("Chicken breast", 200)], remove: [] },
    "a hand-added item doesn't count as the plan's",
  );
}

// Ticked means bought.
{
  const bought = row("Chicken breast", 400, "g", { is_checked: true });
  assertEqual(groceryListChanges([need("Chicken breast", 400)], [bought]), { add: [], remove: [] }, "a ticked item stays ticked");
  assertEqual(groceryListChanges([need("Chicken breast", 250)], [bought]), { add: [], remove: [] }, "needing less changes nothing");
  assertEqual(
    groceryListChanges([need("Chicken breast", 600)], [bought]),
    { add: [need("Chicken breast", 200)], remove: [] },
    "needing more adds only the extra",
  );
  assertEqual(groceryListChanges([need("Chicken breast", 410)], [bought]), { add: [], remove: [] }, "a few grams more isn't listed");
  assertEqual(groceryListChanges([], [bought]), { add: [], remove: [] }, "bought food stays when its meal goes, so an undo doesn't list it again");
  const extra = row("Chicken breast", 200);
  assertEqual(groceryListChanges([need("Chicken breast", 600)], [bought, extra]), { add: [], remove: [] }, "running again changes nothing");
}

// Items taken off the list stay off.
{
  const gone = { name: "Olive oil", quantity: 30, unit: "ml" };
  assertEqual(groceryListChanges([need("Olive oil", 30, "ml")], [], [gone]), { add: [], remove: [] }, "a removed item doesn't come back");
  assertEqual(
    groceryListChanges([need("Olive oil", 75, "ml")], [], [gone]),
    { add: [need("Olive oil", 45, "ml")], remove: [] },
    "unless a new meal needs more than they took off",
  );
}

// Units are separate lines, as the list makes them.
{
  const pieces = row("Eggs", 6, "piece");
  assertEqual(
    groceryListChanges([need("Eggs", 300)], [pieces]),
    { add: [need("Eggs", 300)], remove: [pieces.id] },
    "a different unit is a different line",
  );
}

// Food with no amount, and a duplicate left by an interrupted save.
{
  assertEqual(groceryListChanges([need("Salt", 0, "")], []), { add: [need("Salt", 0, "")], remove: [] }, "no amount is still listed");
  const a = row("Rice", 150);
  const b = row("Rice", 150);
  assertEqual(groceryListChanges([need("Rice", 150)], [a, b]), { add: [], remove: [b.id] }, "a duplicate is cleaned up");
}

console.log("syncList tests passed");
