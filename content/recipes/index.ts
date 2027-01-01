import data from "./recipes.json";

/**
 * The public recipe pages at /high-protein-recipes. Each one comes from a
 * published meal-plan article and must agree with it (recipes.test.ts checks
 * the amounts and the figures). Nutrition is per portion, worked out with the
 * app's own nutrition code.
 *
 * Single recipes only, by decision (1 Jan 2027): planning a week, fitting meals
 * to someone's targets and the shopping list are what Pro is for.
 */
export type RecipeMeal = "Breakfast" | "Lunch" | "Dinner";

export type RecipeIngredient = { qty: number; unit: string; name: string; plural?: string };

export type PublicRecipe = {
  slug: string;
  title: string;
  /** Its heading in the article it comes from. */
  articleName: string;
  article: string;
  meal: RecipeMeal;
  vegetarian: boolean;
  vegan: boolean;
  prepMinutes: number;
  cookMinutes: number;
  intro: string;
  /** For one portion. */
  ingredients: RecipeIngredient[];
  steps: string[];
  keep: string;
  tip: string;
  contains: string[];
  nutrition: {
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    saturatedFat: number;
    fibre: number;
    salt: number;
    iron: number;
    calcium: number;
  };
};

export const RECIPES = data as PublicRecipe[];
export const RECIPES_PATH = "/high-protein-recipes";
export const RECIPES_PUBLISHED = "2027-01-01";
export const MEALS: readonly RecipeMeal[] = ["Breakfast", "Lunch", "Dinner"];

export const findRecipe = (slug: string) => RECIPES.find((r) => r.slug === slug);

const FRACTIONS: Record<string, string> = { "0.25": "¼", "0.5": "½", "0.75": "¾" };

/** 1.5 → "1½", 250 → "250", 1200 → "1,200". */
export function formatQty(n: number): string {
  const whole = Math.floor(n);
  const fraction = FRACTIONS[String(Math.round((n - whole) * 100) / 100)];
  if (!fraction) return (Math.round(n * 10) / 10).toLocaleString("en-GB");
  return whole ? `${whole}${fraction}` : fraction;
}

/** "150 g", "2 tsp" or, for things you count, "2". */
export function formatAmount(i: RecipeIngredient, portions: number): string {
  // Scaled-up teaspoons read better as tablespoons: 12 tsp is 4 tbsp.
  const spoons = (i.qty * portions) / 3;
  if (i.unit === "tsp" && portions > 1 && Number.isInteger(spoons)) return `${formatQty(spoons)}\u00a0tbsp`;
  const qty = formatQty(i.qty * portions);
  return i.unit ? `${qty}\u00a0${i.unit}` : qty;
}

/** The full line for one portion, for structured data: "1 garlic clove, crushed". */
export function ingredientLine(i: RecipeIngredient): string {
  return `${formatAmount(i, 1).replace("\u00a0", " ")} ${i.qty > 1 && i.plural ? i.plural : i.name}`;
}

export function pageDescription(r: PublicRecipe): string {
  const n = r.nutrition;
  const total = r.prepMinutes + r.cookMinutes;
  return `${r.articleName}: ${n.protein} g of protein and ${n.kcal} kcal a portion, in about ${total} minutes. Amounts for 1, 2 or 4 people.`;
}

/** Three others to try: the same meal first, keeping vegetarian recipes together. */
export function relatedRecipes(r: PublicRecipe): PublicRecipe[] {
  const at = RECIPES.indexOf(r);
  const order = (x: PublicRecipe) => (RECIPES.indexOf(x) - at + RECIPES.length) % RECIPES.length;
  const score = (x: PublicRecipe) => (x.meal === r.meal ? 0 : 1) + (x.vegetarian === r.vegetarian ? 0 : 2);
  return RECIPES.filter((x) => x !== r)
    .sort((a, b) => score(a) - score(b) || order(a) - order(b))
    .slice(0, 3);
}
