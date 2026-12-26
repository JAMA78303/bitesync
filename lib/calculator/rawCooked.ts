/**
 * The raw ↔ cooked weight converter on /blog/raw-or-cooked-weight.
 *
 * Every figure is per 100 g from CoFID 2021 (the row codes are noted beside
 * each food), and matches the table in that article: rawCooked.test.ts reads
 * the table and fails if the two drift apart.
 *
 * `factor` is cooked ÷ raw weight. Grains and pulses take on water, so it is
 * raw energy ÷ cooked energy. Meat and fish also lose a little fat, so theirs
 * is raw protein ÷ cooked protein.
 */
type Per100g = { kcal: number; protein: number; carbs: number };

export type RawCookedFood = {
  id: string;
  /** In the picker. */
  label: string;
  /** Mid-sentence: "300 g of cooked white basmati rice". */
  name: string;
  /** What the uncooked weight is called: rice is "dry", chicken is "raw". */
  uncooked: "dry" | "raw";
  factor: number;
  raw: Per100g;
  cooked: Per100g;
};

export const RAW_COOKED_FOODS = [
  // 11-857 → 11-858
  { id: "white-basmati", label: "White basmati rice", name: "white basmati rice", uncooked: "dry", factor: 3.0, raw: { kcal: 351, protein: 8.1, carbs: 83.7 }, cooked: { kcal: 117, protein: 2.8, carbs: 26.5 } },
  // 11-861 → 11-862
  { id: "white-long-grain", label: "White long grain rice", name: "white long grain rice", uncooked: "dry", factor: 2.7, raw: { kcal: 355, protein: 6.7, carbs: 85.1 }, cooked: { kcal: 131, protein: 2.8, carbs: 31.1 } },
  // 11-874 → 11-875 ("Thai fragrant")
  { id: "jasmine", label: "Jasmine (Thai fragrant) rice", name: "jasmine rice", uncooked: "dry", factor: 2.6, raw: { kcal: 352, protein: 6.4, carbs: 84.5 }, cooked: { kcal: 133, protein: 2.3, carbs: 32.1 } },
  // 11-866 → 11-867
  { id: "brown-basmati", label: "Brown basmati rice", name: "brown basmati rice", uncooked: "dry", factor: 2.7, raw: { kcal: 355, protein: 8.9, carbs: 77.6 }, cooked: { kcal: 131, protein: 3.3, carbs: 28.7 } },
  // 11-716 → 11-1129
  { id: "white-pasta", label: "White dried pasta", name: "white pasta", uncooked: "dry", factor: 2.0, raw: { kcal: 343, protein: 11.3, carbs: 75.6 }, cooked: { kcal: 169, protein: 5.5, carbs: 37.2 } },
  // 11-718 → 11-723
  { id: "wholewheat-spaghetti", label: "Wholewheat spaghetti", name: "wholewheat spaghetti", uncooked: "dry", factor: 2.5, raw: { kcal: 329, protein: 12.6, carbs: 68.3 }, cooked: { kcal: 134, protein: 5.2, carbs: 27.5 } },
  // 11-901 → 11-902
  { id: "couscous", label: "Couscous", name: "couscous", uncooked: "dry", factor: 2.0, raw: { kcal: 364, protein: 12, carbs: 79.2 }, cooked: { kcal: 178, protein: 7.2, carbs: 37.5 } },
  // 13-657 → 13-658
  { id: "red-lentils", label: "Red lentils, split", name: "red lentils", uncooked: "dry", factor: 3.0, raw: { kcal: 311, protein: 25.6, carbs: 51.2 }, cooked: { kcal: 102, protein: 8.1, carbs: 16.9 } },
  // 18-488 → 18-323
  { id: "chicken", label: "Chicken", name: "chicken", uncooked: "raw", factor: 0.7, raw: { kcal: 108, protein: 22.3, carbs: 0 }, cooked: { kcal: 148, protein: 32, carbs: 0 } },
  // 16-356 → 16-359
  { id: "salmon", label: "Salmon, farmed", name: "salmon", uncooked: "raw", factor: 0.8, raw: { kcal: 217, protein: 20.4, carbs: 0 }, cooked: { kcal: 232, protein: 25.2, carbs: 0 } },
] as const satisfies readonly RawCookedFood[];

export type WeighedAs = "uncooked" | "cooked";

/** The most the box accepts: 10 kg, well past any batch cook. */
export const MAX_GRAMS = 10_000;

export type RawCookedResult = {
  uncookedGrams: number;
  cookedGrams: number;
  kcal: number;
  protein: number;
  carbs: number;
};

/** Whole grams on a kitchen scale; nearest 10 g once it's past a kilo. */
function roundWeight(grams: number): number {
  return grams >= 1000 ? Math.round(grams / 10) * 10 : Math.round(grams);
}

/**
 * The other weight, and what the portion contains. Nutrition is read from the
 * figures for the weight the person actually measured, so it doesn't pick up
 * the rounding in `factor`.
 */
export function convertRawCooked(food: RawCookedFood, grams: number, weighedAs: WeighedAs): RawCookedResult | null {
  if (!Number.isFinite(grams) || grams <= 0 || grams > MAX_GRAMS) return null;
  const per100 = weighedAs === "cooked" ? food.cooked : food.raw;
  return {
    uncookedGrams: weighedAs === "uncooked" ? grams : roundWeight(grams / food.factor),
    cookedGrams: weighedAs === "cooked" ? grams : roundWeight(grams * food.factor),
    kcal: Math.round((per100.kcal * grams) / 100),
    protein: Math.round((per100.protein * grams) / 100),
    carbs: Math.round((per100.carbs * grams) / 100),
  };
}
