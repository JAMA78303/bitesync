import { readFileSync } from "node:fs";
import { groceryNote, worstSync } from "@/lib/grocery/syncNote";

function assert(ok: boolean, msg: string): void {
  if (!ok) throw new Error(msg);
}

assert(/updated/.test(groceryNote("updated")), "says when the list changed");
assert(/couldn't be updated/.test(groceryNote("failed")), "says when it may be out of step");
for (const quiet of ["unchanged", "none", null, undefined] as const) assert(groceryNote(quiet) === "", `nothing to say: ${quiet}`);

assert(worstSync(["updated", "failed", "none"]) === "failed", "a failure is never hidden by another week's success");
assert(worstSync(["none", "updated"]) === "updated", "a change is reported");
assert(worstSync([]) === "none", "nothing planned, nothing to do");

// Until Jan 2027 no plan change touched the grocery list. Every action that
// changes what's planned has to bring the list with it.
const body = (file: string, name: string) => {
  const code = readFileSync(file, "utf8");
  const start = code.indexOf(`function ${name}(`);
  assert(start >= 0, `${name} is in ${file}`);
  const next = code.slice(start + 1).search(/\n(export )?(async )?function /);
  return code.slice(start, next < 0 ? undefined : start + 1 + next);
};
const mustSync: [string, string[]][] = [
  [
    "lib/supabase/meal-plan-actions.ts",
    ["assignRecipeToSlot", "quickAddMeal", "removeSlotEntry", "clearWeekEntries", "swapPlannedMeal", "undoMealSwap"],
  ],
  ["app/(app)/planner/ai-actions.ts", ["runWeekPlan"]],
  ["app/(app)/recipes/actions.ts", ["updateRecipe", "deleteRecipe", "deleteArchivedRecipes", "deleteAllRecipes"]],
];
for (const [file, names] of mustSync) {
  for (const name of names) assert(/syncGroceryLists?\(/.test(body(file, name)), `${name} must update the grocery list (${file})`);
}

console.log("syncNote tests passed");
