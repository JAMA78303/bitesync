import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cookedWeightFor } from "@/lib/recipes/cookedWeight";
import { convertRawCooked, MAX_GRAMS, RAW_COOKED_FOODS, type RawCookedFood } from "./rawCooked";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

const food = (id: string): RawCookedFood => {
  const f = RAW_COOKED_FOODS.find((x) => x.id === id);
  if (!f) throw new Error(`no food ${id}`);
  return f;
};

// The questions people actually search.
const basmati = food("white-basmati");
const cooked300 = convertRawCooked(basmati, 300, "cooked")!;
assert(cooked300.uncookedGrams === 100, `300 g cooked basmati → ${cooked300.uncookedGrams} g dry`);
assert(cooked300.kcal === 351 && cooked300.protein === 8, `300 g cooked basmati is ${cooked300.kcal} kcal, ${cooked300.protein} g protein`);
assert(convertRawCooked(basmati, 1000, "uncooked")!.cookedGrams === 3000, "1 kg dry basmati → 3 kg");
assert(convertRawCooked(basmati, 250, "cooked")!.uncookedGrams === 83, "250 g cooked basmati → 83 g dry, as the article's batch example");
assert(convertRawCooked(food("white-long-grain"), 300, "cooked")!.uncookedGrams === 111, "300 g cooked long grain → 111 g dry");
const chicken = convertRawCooked(food("chicken"), 150, "uncooked")!;
assert(chicken.cookedGrams === 105 && chicken.protein === 33, `150 g raw chicken → ${chicken.cookedGrams} g, ${chicken.protein} g protein`);

// Nothing sensible to convert.
for (const bad of [0, -5, NaN, Infinity, MAX_GRAMS + 1]) {
  assert(convertRawCooked(basmati, bad, "cooked") === null, `${bad} g should give no answer`);
}

for (const f of RAW_COOKED_FOODS as readonly RawCookedFood[]) {
  // The factor has to follow from the figures it sits beside.
  const measured = f.uncooked === "dry" ? f.raw.kcal / f.cooked.kcal : f.raw.protein / f.cooked.protein;
  assert(Math.abs(measured - f.factor) <= 0.06, `${f.id}: factor ${f.factor}, but its figures give ${measured.toFixed(2)}`);

  // The same portion has to come out alike whichever way it was weighed.
  const dry = convertRawCooked(f, 200, "uncooked")!;
  const back = convertRawCooked(f, dry.cookedGrams, "cooked")!;
  assert(Math.abs(back.uncookedGrams - 200) <= 1, `${f.id}: 200 g comes back as ${back.uncookedGrams} g`);
  // Salmon gives up some fat in the oven, so its energy moves more than the rest.
  const tolerance = f.id === "salmon" ? 0.15 : 0.05;
  assert(Math.abs(back.kcal - dry.kcal) / dry.kcal <= tolerance, `${f.id}: ${dry.kcal} vs ${back.kcal} kcal`);
}

// Recipes use the same factors for the staples both cover.
for (const [name, id] of [["basmati rice", "white-basmati"], ["brown rice", "brown-basmati"], ["pasta", "white-pasta"], ["wholewheat pasta", "wholewheat-spaghetti"], ["couscous", "couscous"]]) {
  assert(cookedWeightFor(name, 100) === Math.round(food(id).factor * 100), `${name}: recipes say ${cookedWeightFor(name, 100)} g`);
}

// The article's tables say what the converter says.
const article = readFileSync(join(process.cwd(), "content/blog/raw-or-cooked-weight.mdx"), "utf8");
const rows = article
  .split("\n")
  .filter((l) => l.startsWith("|"))
  .map((l) => l.split("|").slice(1, -1).map((c) => c.trim()));
const kcal = (cell: string) => Number(cell.match(/^(\d+) kcal/)?.[1]);
for (const f of RAW_COOKED_FOODS as readonly RawCookedFood[]) {
  const row = rows.find((r) => r[0] === f.label && r.length === 4);
  assert(!!row, `${f.label} is missing from the article's table`);
  assert(kcal(row![1]) === f.raw.kcal && kcal(row![2]) === f.cooked.kcal, `${f.label}: table energy differs from the converter`);
  assert(row![3] === `${Math.round(f.factor * 100)} g cooked`, `${f.label}: table says ${row![3]}`);
}
const toGrams = (cell: string) => (cell.endsWith("kg") ? parseFloat(cell) * 1000 : parseFloat(cell));
const riceRows = rows.filter((r) => r.length === 3 && /^\d/.test(r[0]));
assert(riceRows.length === 6, `expected 6 rice rows, got ${riceRows.length}`);
for (const [dry, white, longGrain] of riceRows) {
  assert(toGrams(white) === convertRawCooked(basmati, toGrams(dry), "uncooked")!.cookedGrams, `${dry} dry basmati: ${white}`);
  assert(toGrams(longGrain) === convertRawCooked(food("white-long-grain"), toGrams(dry), "uncooked")!.cookedGrams, `${dry} dry long grain: ${longGrain}`);
}

console.log("rawCooked: all assertions passed");
