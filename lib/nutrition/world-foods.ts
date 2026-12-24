import type { NutritionPer100g } from "@/types";
import { everydayNameKey, findByEverydayName } from "@/lib/nutrition/everydayNames";
import type { MicroEntry } from "@/lib/nutrition/micros";

/**
 * Foods CoFID has no row for, each from a named source, with the vitamins and
 * minerals when the source gives them.
 *
 * Every CoFID row is a different food for these names ("corn tortillas" took
 * the wheat one, "american cheese" took Caerphilly), so a whole name listed
 * here is never searched in CoFID.
 *
 * All figures are per 100 g as bought. USDA counts fibre inside carbohydrate;
 * these rows take it out, as CoFID and UK labels do. A vitamin the source
 * doesn't give is left out, which means unknown, never 0. USDA has no iodine.
 * UK labels carry no vitamins, so those rows have none.
 *
 * USDA = FoodData Central, SR Legacy, by FDC id (read 15 Dec 2026).
 */
type WorldFood = {
  name: string;
  /** Other whole names for the same food. Plurals and words like "fresh" are handled. */
  aliases: readonly string[];
  source: string;
  per_100g: NutritionPer100g;
  typical_piece_g?: number;
  micros?: Partial<Omit<MicroEntry, "saturated_fat_g" | "salt_g" | "sugar_g">>;
};

function row(
  kcal: number,
  protein: number,
  carbs: number,
  fat: number,
  fibre: number,
  sugar: number,
  sodium: number,
  saturated: number,
): NutritionPer100g {
  return {
    calories: kcal,
    protein_g: protein,
    carbs_g: carbs,
    fat_g: fat,
    fibre_g: fibre,
    sugar_g: sugar,
    sodium_mg: sodium,
    saturated_fat_g: saturated,
  };
}

/** Plants have no B12, vitamin D or retinol. */
const PLANT = { vitamin_b12_mcg: 0, vitamin_d_mcg: 0, retinol_mcg: 0 } as const;

export const WORLD_FOODS: readonly WorldFood[] = [
  // --- Grains, noodles and wrappers ---
  {
    name: "corn tortilla",
    aliases: ["corn tortilla wrap", "soft corn tortilla", "white corn tortilla", "yellow corn tortilla", "maize tortilla"],
    source: "USDA 175036 Tortillas, ready-to-bake or -fry, corn. A 6-inch one is 26 g",
    per_100g: row(218, 5.7, 38.3, 2.85, 6.3, 0.88, 45, 0.45),
    typical_piece_g: 26,
    micros: {
      ...PLANT, vitamin_a_mcg: 0, vitamin_c_mg: 0, folate_mcg: 5, iron_mg: 1.23, calcium_mg: 81,
      zinc_mg: 1.31, magnesium_mg: 72, potassium_mg: 186, selenium_mcg: 6.1,
    },
  },
  {
    name: "masa harina",
    aliases: ["masa", "masa flour", "corn masa", "corn masa flour"],
    source: "USDA 169696 Corn flour, masa, unenriched, white (UK packs aren't enriched)",
    per_100g: row(363, 8.46, 70.2, 3.69, 6.4, 1.61, 5, 0.53),
    micros: {
      ...PLANT, vitamin_a_mcg: 0, vitamin_c_mg: 0, folate_mcg: 29, iron_mg: 1.47, calcium_mg: 138,
      zinc_mg: 1.8, magnesium_mg: 93, potassium_mg: 262, selenium_mcg: 10.5,
    },
  },
  {
    name: "teff",
    aliases: ["teff grain", "teff flour", "brown teff", "brown teff flour"],
    source: "USDA 169747 Teff, uncooked",
    per_100g: row(367, 13.3, 65.1, 2.38, 8, 1.84, 12, 0.45),
    micros: {
      ...PLANT, vitamin_a_mcg: 0, iron_mg: 7.63, calcium_mg: 180, zinc_mg: 3.63, magnesium_mg: 184,
      potassium_mg: 427, selenium_mcg: 4.4,
    },
  },
  {
    name: "amaranth grain",
    aliases: ["amaranth", "amaranth seeds"],
    source: "USDA 170682 Amaranth grain, uncooked. Was 243 kcal and 42 g carbohydrate; bare \"amaranth\" took the leaves (18 kcal)",
    per_100g: row(371, 13.6, 58.5, 7.02, 6.7, 1.69, 4, 1.46),
    micros: {
      ...PLANT, vitamin_a_mcg: 0, vitamin_c_mg: 4.2, folate_mcg: 82, iron_mg: 7.61, calcium_mg: 159,
      zinc_mg: 2.87, magnesium_mg: 248, potassium_mg: 508, selenium_mcg: 18.7,
    },
  },
  {
    name: "spelt grain",
    aliases: ["spelt", "spelt berries", "pearled spelt", "farro", "pearled farro", "farro grain"],
    source: "USDA 169745 Spelt, uncooked. Was 518 kcal and 29 g fat. Farro is spelt or its close relative emmer",
    per_100g: row(338, 14.6, 59.5, 2.43, 10.7, 6.82, 8, 0.41),
    micros: {
      ...PLANT, vitamin_a_mcg: 0, vitamin_c_mg: 0, folate_mcg: 45, iron_mg: 4.44, calcium_mg: 27,
      zinc_mg: 3.28, magnesium_mg: 136, potassium_mg: 388, selenium_mcg: 11.7,
    },
  },
  {
    name: "millet grain",
    aliases: ["millet", "hulled millet", "dry millet"],
    source: "Minton & Donello Millet Grain label (Ocado 656610011), per 100 g dry; vitamins USDA 169702 Millet, raw",
    per_100g: row(378, 11, 72.1, 4.5, 8.8, 0.8, 4, 0.8),
    micros: {
      ...PLANT, vitamin_a_mcg: 0, vitamin_c_mg: 0, folate_mcg: 85, iron_mg: 3.01, calcium_mg: 8,
      zinc_mg: 1.68, magnesium_mg: 114, potassium_mg: 195, selenium_mcg: 2.7,
    },
  },
  {
    name: "glass noodles",
    aliases: ["cellophane noodles", "bean thread noodles", "mung bean noodles", "mung bean vermicelli", "dried glass noodles", "crystal noodles"],
    source: "USDA 174258 Noodles, chinese, cellophane or long rice (mung beans), dehydrated",
    per_100g: row(351, 0.16, 85.6, 0.06, 0.5, 0, 10, 0.02),
    micros: {
      ...PLANT, vitamin_a_mcg: 0, vitamin_c_mg: 0, folate_mcg: 2, iron_mg: 2.17, calcium_mg: 25,
      zinc_mg: 0.41, magnesium_mg: 3, potassium_mg: 10, selenium_mcg: 7.9,
    },
  },
  {
    name: "konjac noodles",
    aliases: ["shirataki noodles", "shirataki", "konjac shirataki noodles", "miracle noodles", "slim noodles", "konjac rice", "konjac pasta", "bare naked noodles", "zero noodles"],
    source: "Saitaku Konjac Shirataki Noodles label (Ocado 397244011). Took plain noodles, 338 kcal",
    per_100g: row(10, 0, 0.8, 0, 3.5, 0, 20, 0),
  },
  {
    name: "rice paper",
    aliases: ["rice paper wrapper", "rice paper sheet", "rice paper roll wrapper", "summer roll wrapper", "vietnamese rice paper", "rice pancake wrapper"],
    source: "Blue Dragon Spring Roll Wrappers label (Ocado 83883011; rice flour, tapioca, water, salt). Took raw basmati rice",
    per_100g: row(336, 1.6, 80.3, 0.6, 0.7, 0, 680, 0.1),
  },
  {
    name: "wonton wrapper",
    aliases: ["wonton skins", "gyoza wrapper", "gyoza skins", "dumpling wrapper", "dumpling skins", "egg roll wrapper", "potsticker wrapper"],
    source: "USDA 172802 Wonton wrappers (includes egg roll wrappers). Was 243 kcal and 8 g fat. Sugar not given",
    per_100g: row(291, 9.8, 56.1, 1.5, 1.8, 0, 572, 0.26),
    micros: {
      vitamin_a_mcg: 4, retinol_mcg: 4, vitamin_c_mg: 0, vitamin_b12_mcg: 0.02, folate_mcg: 86, iron_mg: 3.36,
      calcium_mg: 47, zinc_mg: 0.71, magnesium_mg: 20, potassium_mg: 82, selenium_mcg: 28.2,
    },
  },
  {
    name: "gnocchi",
    aliases: ["potato gnocchi", "gnocchi potato", "fresh gnocchi", "gnocchi spinach", "spinach gnocchi", "mini gnocchi", "sweet potato gnocchi"],
    source: "Tesco Gnocchi 500g label (273961567). Was 420 kcal and 13 g fat",
    per_100g: row(164, 3.5, 36.1, 0.3, 1.7, 0.4, 264, 0.2),
  },
  {
    name: "red lentil pasta",
    aliases: ["lentil pasta", "red lentil penne", "red lentil fusilli", "red lentil spaghetti", "lentil penne", "lentil fusilli"],
    source: "Barilla Red Lentil Pasta label (barcode 8076809574976), per 100 g dry. Took boiled red lentils",
    per_100g: row(331, 25, 49.6, 1.2, 11, 2, 1, 0.3),
  },
  {
    name: "brioche",
    aliases: ["brioche loaf", "sliced brioche", "brioche slice", "brioche bread"],
    source: "Sainsbury's Sliced Brioche Loaf 500g label, fibre from Tesco's (308459216). Was 529 kcal and 31 g fat",
    per_100g: row(352, 8, 53.3, 11.4, 1.7, 12.4, 320, 1.6),
  },
  {
    name: "brioche burger bun",
    aliases: ["brioche bun", "sliced brioche bun", "brioche hot dog bun", "brioche hot dog roll", "brioche roll", "burger bun brioche"],
    source: "Tesco Brioche Burger Buns 4 pack label (305047759)",
    per_100g: row(273, 8.3, 47.5, 4.6, 4.4, 9.5, 284, 1.2),
  },
  {
    name: "graham cracker",
    aliases: ["graham cracker crumbs", "honey graham cracker"],
    source: "USDA 174957 Cookies, graham crackers, plain or honey",
    per_100g: row(430, 6.69, 74.3, 10.6, 3.4, 24.8, 516, 1.63),
    micros: {
      ...PLANT, vitamin_a_mcg: 0, vitamin_c_mg: 0, folate_mcg: 91, iron_mg: 3.78, calcium_mg: 77,
      zinc_mg: 0.96, magnesium_mg: 40, potassium_mg: 170, selenium_mcg: 6.3,
    },
  },

  // --- Vegetables ---
  {
    name: "enoki mushrooms",
    aliases: ["enoki", "enokitake", "enoki mushroom"],
    source: "USDA 169382 Mushrooms, enoki, raw. Took white mushrooms fried in oil",
    per_100g: row(37, 2.66, 5.11, 0.29, 2.7, 0.22, 3, 0.03),
    micros: {
      vitamin_a_mcg: 0, retinol_mcg: 0, vitamin_c_mg: 0, vitamin_d_mcg: 0.1, vitamin_b12_mcg: 0, folate_mcg: 48,
      iron_mg: 1.15, calcium_mg: 0, zinc_mg: 0.65, magnesium_mg: 16, potassium_mg: 359, selenium_mcg: 2.2,
    },
  },
  {
    name: "hash browns",
    aliases: ["frozen hash browns", "hash brown patties", "hash browns frozen"],
    source: "McCain Hash Browns label (Waitrose 034166), per 100 g frozen. Was 187 kcal and 30 g carbohydrate",
    per_100g: row(164, 2.3, 21, 7.4, 2.2, 0.5, 236, 0.5),
  },

  // --- Seeds ---
  {
    name: "hemp seeds",
    aliases: ["hemp hearts", "hulled hemp seeds", "shelled hemp seeds", "hemp seed hearts", "shelled hemp"],
    source: "USDA 170148 Seeds, hemp seed, hulled",
    per_100g: row(553, 31.6, 4.67, 48.8, 4, 1.5, 5, 4.6),
    micros: {
      ...PLANT, vitamin_a_mcg: 1, vitamin_c_mg: 0.5, folate_mcg: 110, iron_mg: 7.95, calcium_mg: 70,
      zinc_mg: 9.9, magnesium_mg: 700, potassium_mg: 1200,
    },
  },
  {
    name: "chia seeds",
    aliases: ["chia", "black chia seeds", "white chia seeds", "milled chia seeds"],
    source: "USDA 170554 Seeds, chia seeds, dried. Was the same entry with its fibre still in the carbohydrate (42 g)",
    per_100g: row(486, 16.5, 7.7, 30.7, 34.4, 0, 16, 3.33),
    micros: {
      ...PLANT, vitamin_a_mcg: 0, vitamin_c_mg: 1.6, folate_mcg: 49, iron_mg: 7.72, calcium_mg: 631,
      zinc_mg: 4.58, magnesium_mg: 335, potassium_mg: 407, selenium_mcg: 55.2,
    },
  },
  {
    name: "flaxseeds",
    aliases: ["flaxseed", "flax seeds", "flax", "linseeds", "ground flaxseed", "ground flaxseeds", "milled flaxseed", "flaxseed meal", "flax meal", "ground linseeds", "milled linseeds", "golden flaxseed", "golden linseeds"],
    source: "USDA 169414 Seeds, flaxseed. Was the same entry with its fibre still in the carbohydrate (29 g)",
    per_100g: row(534, 18.3, 1.6, 42.2, 27.3, 1.55, 30, 3.66),
    micros: {
      ...PLANT, vitamin_a_mcg: 0, vitamin_c_mg: 0.6, folate_mcg: 87, iron_mg: 5.73, calcium_mg: 255,
      zinc_mg: 4.34, magnesium_mg: 392, potassium_mg: 813, selenium_mcg: 25.4,
    },
  },

  // --- Dairy ---
  {
    name: "queso fresco",
    aliases: [],
    source: "USDA 172223 Cheese, fresh, queso fresco",
    per_100g: row(299, 18.1, 2.98, 23.8, 0, 2.32, 751, 12.9),
    micros: {
      vitamin_a_mcg: 224, retinol_mcg: 221, vitamin_c_mg: 0, vitamin_d_mcg: 2.7, vitamin_b12_mcg: 1.68,
      folate_mcg: 7, iron_mg: 0.2, calcium_mg: 566, zinc_mg: 2.58, magnesium_mg: 24, potassium_mg: 129, selenium_mcg: 19.3,
    },
  },
  {
    name: "cotija cheese",
    aliases: ["cotija", "queso cotija"],
    source: "USDA 170898 Cheese, mexican, queso cotija",
    per_100g: row(366, 20, 3.97, 30, 0, 0, 1400, 17.5),
    micros: {
      vitamin_a_mcg: 229, retinol_mcg: 223, vitamin_c_mg: 0, vitamin_d_mcg: 0.5, vitamin_b12_mcg: 2.26,
      folate_mcg: 10, iron_mg: 0, calcium_mg: 800, zinc_mg: 3.87, magnesium_mg: 38, potassium_mg: 125, selenium_mcg: 17.7,
    },
  },
  {
    name: "monterey jack cheese",
    aliases: ["monterey jack", "monterey cheese", "jack cheese", "pepper jack", "pepper jack cheese", "grated monterey jack", "shredded monterey jack", "shredded monterey jack cheese"],
    source: "USDA 170844 Cheese, monterey. Pepper jack is the same cheese with chillies; it took stuffed green peppers",
    per_100g: row(373, 24.5, 0.68, 30.3, 0, 0.5, 600, 19.1),
    micros: {
      vitamin_a_mcg: 198, retinol_mcg: 192, vitamin_c_mg: 0, vitamin_d_mcg: 0.6, vitamin_b12_mcg: 0.83,
      folate_mcg: 18, iron_mg: 0.72, calcium_mg: 746, zinc_mg: 3, magnesium_mg: 27, potassium_mg: 81, selenium_mcg: 14.5,
    },
  },
  {
    name: "burrata",
    aliases: ["burrata cheese"],
    source: "Tesco Finest Italian Burrata 250g label (312827121), drained",
    per_100g: row(258, 10.1, 2, 23.3, 0, 0, 164, 15.6),
  },
  {
    name: "labneh",
    aliases: ["labne", "lebneh", "strained yoghurt cheese"],
    source: "YAMAS! Labneh label (Ocado 665701011)",
    per_100g: row(193, 8.1, 4.1, 16, 0, 4, 320, 11),
  },
  {
    name: "protein yoghurt",
    aliases: ["high protein yoghurt", "natural protein yoghurt", "protein yoghurt natural", "arla protein yoghurt"],
    source: "Arla Protein Natural Yogurt label. Took ordinary low fat yogurt, with half the protein",
    per_100g: row(65, 11, 4, 0.2, 0, 4, 48, 0.1),
  },

  {
    name: "frozen yoghurt",
    aliases: ["vanilla frozen yoghurt", "froyo", "fro yo", "greek style frozen yoghurt"],
    source: "M&S Greek Style Vanilla Fro-Yo label (fdp60546951). Was 243 kcal and 47 g carbohydrate",
    per_100g: row(131, 6.2, 19.9, 2.9, 0, 18.5, 52, 1.9),
  },
  {
    name: "coconut cream",
    aliases: ["tinned coconut cream", "canned coconut cream", "uht coconut cream", "coconut cream carton"],
    source: "Blue Dragon Coconut Cream 250ml label (Morrisons 100418105), per 100 ml. Was 61 kcal and 0.5 g fat",
    per_100g: row(206, 3.4, 1.9, 20, 0, 1.9, 0, 19),
  },

  // --- Meat and meat-free ---
  {
    name: "skirt steak",
    aliases: ["beef skirt", "beef skirt steak", "skirt", "inside skirt steak"],
    source: "USDA 172158 Beef, plate steak, boneless, inside skirt, lean and fat, raw",
    per_100g: row(187, 20.4, 0, 11.7, 0, 0, 64, 4.63),
    micros: {
      vitamin_a_mcg: 4, retinol_mcg: 4, vitamin_c_mg: 0, vitamin_d_mcg: 0.1, vitamin_b12_mcg: 2.31, folate_mcg: 3,
      iron_mg: 1.71, calcium_mg: 6, zinc_mg: 5.99, magnesium_mg: 20, potassium_mg: 262, selenium_mcg: 22.2,
    },
  },
  {
    name: "turkey bacon",
    aliases: ["turkey rashers", "turkey bacon rashers", "unsmoked turkey rashers", "smoked turkey rashers", "turkey bacon slices"],
    source: "Mattessons Unsmoked Turkey Rashers label (Tesco 320556072); carbohydrate from its smoked rashers. Took raw dark turkey, with no salt",
    per_100g: row(117, 23.2, 1.2, 2.1, 0, 1, 880, 0.7),
    typical_piece_g: 25,
  },
  {
    name: "parma ham",
    aliases: ["prosciutto", "parma ham slices", "prosciutto di parma", "prosciutto slices", "prosciutto crudo"],
    source: "Tesco Finest 20 Month Matured Parma Ham label (298261793). Was 422 kcal and 74 g carbohydrate",
    per_100g: row(274, 28, 0, 18, 0, 0, 1900, 6),
  },
  {
    name: "beef jerky",
    aliases: ["jerky", "beef biltong jerky"],
    source: "Jack Link's Beef Jerky Original label (Tesco 323850110). Took lean raw beef",
    per_100g: row(252, 35, 20, 3.5, 0, 18, 2000, 1.5),
  },
  {
    name: "beyond burger",
    aliases: ["beyond meat burger", "beyond meat", "beyond burger patty", "beyond beef"],
    source: "Beyond Burger Plant Based Patties 226g label (Tesco 305734051). Took a raw beef burger",
    per_100g: row(196, 16, 5.6, 12, 1.2, 0.6, 300, 2.9),
  },

  // --- Sauces, sweeteners and baking ---
  {
    name: "ranch dressing",
    aliases: ["ranch", "ranch sauce", "buttermilk ranch dressing"],
    source: "USDA 173592 Salad dressing, ranch dressing, regular",
    per_100g: row(430, 1.32, 5.9, 44.5, 0, 4.69, 901, 6.96),
    micros: {
      vitamin_a_mcg: 15, retinol_mcg: 13, vitamin_c_mg: 0, vitamin_d_mcg: 0.1, vitamin_b12_mcg: 0.17, folate_mcg: 4,
      iron_mg: 0.3, calcium_mg: 28, zinc_mg: 0.17, magnesium_mg: 5, potassium_mg: 64, selenium_mcg: 3.5,
    },
  },
  {
    name: "tamarind paste",
    aliases: ["tamarind", "tamarind puree", "tamarind sauce paste"],
    source: "Bart Tamarind Paste label (Ocado 10999011)",
    per_100g: row(117, 0.9, 26.4, 0, 0, 16.9, 320, 0),
  },
  {
    name: "agave syrup",
    aliases: ["agave", "agave nectar", "light agave syrup", "blue agave syrup", "light agave nectar"],
    source: "USDA 170277 Sweetener, syrup, agave",
    per_100g: row(310, 0.09, 76.2, 0.45, 0.2, 68, 4, 0),
    micros: {
      ...PLANT, vitamin_a_mcg: 8, vitamin_c_mg: 17, folate_mcg: 30, iron_mg: 0.09, calcium_mg: 1,
      zinc_mg: 0.01, magnesium_mg: 1, potassium_mg: 4, selenium_mcg: 1.7,
    },
  },
  {
    name: "maple syrup",
    aliases: ["pure maple syrup", "real maple syrup", "canadian maple syrup"],
    source: "USDA 169661 Syrups, maple. Took golden syrup",
    per_100g: row(260, 0.04, 67, 0.06, 0, 60.5, 12, 0.01),
    micros: {
      ...PLANT, vitamin_a_mcg: 0, vitamin_c_mg: 0, folate_mcg: 0, iron_mg: 0.11, calcium_mg: 102,
      zinc_mg: 1.47, magnesium_mg: 21, potassium_mg: 212, selenium_mcg: 0.6,
    },
  },
  {
    name: "zero calorie sweetener",
    aliases: ["stevia", "erythritol", "stevia drops", "liquid stevia", "sweetener", "artificial sweetener", "monk fruit sweetener", "monk fruit", "truvia", "sucralose", "stevia powder", "sweetener tablets"],
    source: "Erythritol is 0 kcal per g on UK labels, and stevia, sucralose and monk fruit are used in milligrams",
    per_100g: row(0, 0, 0, 0, 0, 0, 0, 0),
    micros: {
      ...PLANT, vitamin_a_mcg: 0, vitamin_c_mg: 0, folate_mcg: 0, iron_mg: 0, calcium_mg: 0,
      zinc_mg: 0, magnesium_mg: 0, potassium_mg: 0, selenium_mcg: 0, iodine_mcg: 0,
    },
  },
  {
    name: "dark chocolate 70%",
    aliases: [
      "70% dark chocolate", "dark chocolate 70", "70% chocolate", "dark chocolate 70% cocoa", "70% cocoa dark chocolate",
      "85% dark chocolate", "dark chocolate 85%", "dark chocolate 85% cocoa", "75% dark chocolate", "80% dark chocolate",
    ],
    source: "USDA 170273 Chocolate, dark, 70-85% cacao solids. Took a mint fondant chocolate",
    per_100g: row(598, 7.79, 35, 42.6, 10.9, 24, 20, 24.5),
    micros: {
      vitamin_a_mcg: 2, retinol_mcg: 0, vitamin_b12_mcg: 0.28, iron_mg: 11.9, calcium_mg: 73, zinc_mg: 3.31,
      magnesium_mg: 228, potassium_mg: 715, selenium_mcg: 6.8,
    },
  },
  {
    name: "low calorie cooking spray",
    aliases: ["cooking spray", "frylight", "fry light", "1 cal cooking spray", "1 cal spray", "one cal spray", "low cal spray", "spray oil", "oil spray", "olive oil spray", "low calorie oil spray"],
    source: "Frylight Sunflower Oil Cooking Spray label (Tesco 274088977), per 100 ml; a spray is 0.2 ml",
    per_100g: row(483, 0, 0, 49.7, 0, 0, 0, 5.5),
  },

  // --- Protein and sports ---
  {
    name: "powdered peanut butter",
    aliases: ["peanut butter powder", "pb2", "peanut powder", "pbfit", "pb fit", "pb2 powder"],
    source: "PB2 label (13 g: 60 kcal, 6 g protein, 5 g carbohydrate with 1 g fibre); fat from the energy. Took dry roasted peanuts",
    per_100g: row(462, 46, 31, 15.3, 8, 15, 692, 2.3),
  },
  {
    name: "casein protein powder",
    aliases: ["casein", "casein protein", "casein powder", "micellar casein"],
    source: "Myprotein Impact Micellar Casein label",
    per_100g: row(347, 79, 3.8, 1.6, 0, 2.9, 100, 0.9),
  },
  {
    name: "collagen powder",
    aliases: ["collagen", "collagen peptides", "hydrolysed collagen", "hydrolyzed collagen", "collagen powder generic", "marine collagen", "bovine collagen", "collagen peptides powder"],
    source: "Myprotein Collagen Protein, unflavoured, label. Was 530 kcal and 10 g protein",
    per_100g: row(360, 90, 0, 0, 0, 0, 200, 0),
  },
  {
    name: "creatine",
    aliases: ["creatine monohydrate", "creatine powder", "micronised creatine"],
    source: "Not used for energy; UK labels state 0 kcal",
    per_100g: row(0, 0, 0, 0, 0, 0, 0, 0),
    micros: {
      ...PLANT, vitamin_a_mcg: 0, vitamin_c_mg: 0, folate_mcg: 0, iron_mg: 0, calcium_mg: 0,
      zinc_mg: 0, magnesium_mg: 0, potassium_mg: 0, selenium_mcg: 0, iodine_mcg: 0,
    },
  },
  {
    name: "isotonic drink",
    aliases: ["sports drink", "isotonic sports drink", "lucozade sport", "lucozade sport orange"],
    source: "Lucozade Sport Orange label (Ocado 681423011), per 100 ml. Was 521 kcal and 27 g fat",
    per_100g: row(27, 0, 6.3, 0, 0, 3.5, 48, 0),
  },

  // --- Label figures read from Open Food Facts by barcode, 15 Dec 2026, each checked against its own energy ---
  {
    name: "kefir",
    aliases: ["kefir milk", "milk kefir", "plain kefir", "natural kefir", "kefir drink", "dairy kefir"],
    source: "Biotiful Kefir Drink Original label (5060337221085). Was 180 kcal and 24 g carbohydrate",
    per_100g: row(59, 3.5, 4.6, 2.9, 0, 2.8, 39, 2.1),
  },
  {
    name: "soured cream",
    aliases: ["sour cream", "full fat soured cream"],
    source: "Tesco Soured Cream label (5052003444270). Took clotted cream, 586 kcal",
    per_100g: row(174, 2.6, 2.7, 17, 0, 2.7, 24, 11.3),
  },
  {
    name: "5% fat greek yoghurt",
    aliases: ["greek yoghurt 5%", "full fat strained greek yoghurt", "fage total 5%", "fage 5%", "5% greek yoghurt", "total 5% greek yoghurt", "fage total 5% greek yoghurt"],
    source: "Fage Total 5% label (5201054017531)",
    per_100g: row(93, 9, 3, 5, 0, 3, 40, 3.6),
  },
  {
    name: "coconut yoghurt",
    aliases: ["dairy free coconut yoghurt", "natural coconut yoghurt", "coconut milk yoghurt", "plain coconut yoghurt", "dairy free yoghurt coconut"],
    source: "The Coconut Collab Natural label (5060426811005). Took low-fat dairy yogurt",
    per_100g: row(121, 0.9, 7, 9.8, 1.7, 1, 20, 8.8),
  },
  {
    name: "babybel",
    aliases: ["babybel cheese", "mini babybel", "babybel original", "mini babybel original"],
    source: "Mini Babybel Original label (3073780918763). Was 243 kcal and 47 g carbohydrate",
    per_100g: row(295, 22, 0, 23, 0, 0, 670, 15.5),
    typical_piece_g: 20,
  },
  {
    name: "vegan cheese",
    aliases: ["dairy free cheese", "vegan cheddar", "vegan cheese slice", "plant based cheese", "vegan cheddar cheese", "dairy free cheddar"],
    source: "Violife Original slices label (5202390021756)",
    per_100g: row(285, 0, 20, 23, 0, 0, 920, 21),
  },
  {
    name: "rice milk",
    aliases: ["rice drink", "unsweetened rice milk", "rice milk unsweetened"],
    source: "Rice Drink label (5056053306212), per 100 ml. Took dry rice, 355 kcal",
    per_100g: row(50, 0.1, 9.9, 1.1, 0, 7.1, 32, 0.1),
  },
  {
    name: "hemp milk",
    aliases: ["hemp drink", "unsweetened hemp milk", "hemp seed milk", "hemp milk unsweetened"],
    source: "Good Hemp Creamy Seed Milk label (5060076101648), per 100 ml. Took cow's milk",
    per_100g: row(26, 0.2, 0.1, 2.7, 0, 0, 0, 0.3),
  },
  {
    name: "cashew milk",
    aliases: ["cashew drink", "cashew nut milk", "cashew nut drink", "unsweetened cashew milk"],
    source: "Morrisons Cashew Drink label (5010251931492), per 100 ml. Took cow's milk",
    per_100g: row(32, 1, 2.4, 2, 0.2, 2.2, 32, 0.4),
  },
  {
    name: "pea milk",
    aliases: ["pea protein milk", "unsweetened pea milk", "pea drink", "pea protein drink", "ripple milk"],
    source: "Mighty Pea Unsweetened label (5060674960012), per 100 ml. Took cow's milk",
    per_100g: row(27, 2.4, 0.2, 1.9, 0.1, 0.1, 80, 0.3),
  },
  {
    name: "whey protein isolate",
    aliases: ["whey isolate", "whey isolate powder", "whey protein isolate powder", "isolate protein powder", "isolate whey protein"],
    source: "Myprotein Impact Whey Isolate label (5059883118314)",
    per_100g: row(359, 83, 3.6, 1.2, 0, 1.7, 256, 0.6),
  },
  {
    name: "chicken sausages",
    aliases: ["chicken sausage", "lean chicken sausage", "chicken chipolata", "heck chicken sausage", "chicken sausage link", "chicken italia sausage"],
    source: "Heck Chicken Italia Chipolatas label (5060317350040). Took pork sausages, 309 kcal",
    per_100g: row(118, 19, 3.4, 2.7, 0, 0, 640, 0.9),
  },
  {
    name: "chickpea pasta",
    aliases: ["chickpea fusilli", "chickpea penne", "banza", "banza pasta", "dried chickpea pasta", "banza chickpea pasta", "legume pasta"],
    source: "Aldi Free From Chickpea Fusilli label (4088600206486), dry; energy worked out from the macros. Took boiled wheat pasta",
    per_100g: row(366, 19.9, 54.3, 5.4, 10.3, 1.5, 14, 1),
  },
  {
    name: "protein pasta",
    aliases: ["high protein pasta", "high protein fusilli", "high protein penne", "protein penne", "protein spaghetti", "protein fusilli", "barilla protein pasta", "high protein spaghetti"],
    source: "M&S High Protein Fusilli label (29379507), dry. Open Food Facts has 20 g sugars, a slipped point for 2.0",
    per_100g: row(340, 22, 55.3, 1.9, 6.8, 2, 20, 0.4),
  },
  {
    name: "gluten free pasta",
    aliases: ["gluten free fusilli", "gluten free penne", "gluten free spaghetti", "gluten free macaroni", "gf pasta", "brown rice pasta", "rice pasta", "dried gluten free pasta"],
    source: "Lidl Baresa Gluten Free Fusilli label (4052917878261), dry. Took egg pasta",
    per_100g: row(358, 6.5, 79, 1.5, 1.1, 0, 0, 0.3),
  },
  {
    name: "protein bread",
    aliases: ["high protein bread", "protein loaf", "high protein loaf", "protein toast"],
    source: "Jasons White Sourdough with Protein label (5025125000075)",
    per_100g: row(238, 20.3, 22.2, 6.4, 5.6, 1.7, 392, 0.6),
  },
  {
    name: "wholemeal tortilla wraps",
    aliases: ["wholemeal wrap", "wholemeal tortilla", "wholemeal tortilla wrap", "wholewheat tortilla", "wholewheat wrap", "wholewheat tortilla wrap", "whole wheat tortilla", "whole wheat wrap", "wholegrain wrap", "brown wrap"],
    source: "Tesco (Nevill's) Wholemeal Tortilla Wraps label (5057753924553); a wrap is 61 g",
    per_100g: row(284, 8.8, 45.9, 5.1, 9.4, 3.7, 396, 2.3),
    typical_piece_g: 61,
  },
  {
    name: "coconut flour",
    aliases: ["organic coconut flour"],
    source: "Holland & Barrett Coconut Flour label (5059604687235). Took desiccated coconut, 604 kcal",
    per_100g: row(344, 20, 21, 12, 37, 21, 39, 11),
  },
  {
    name: "wholemeal spelt flour",
    aliases: ["spelt flour", "wholegrain spelt flour", "whole spelt flour"],
    source: "Doves Farm Wholemeal Spelt Flour label (5011766010078). Took cornflour",
    per_100g: row(339, 11, 62, 2.9, 11, 0.5, 12, 0.5),
  },
  {
    name: "white spelt flour",
    aliases: ["light spelt flour"],
    source: "Doves Farm White Spelt Flour label (5011766010184)",
    per_100g: row(352, 10, 72, 2, 3.5, 0.3, 12, 0.4),
  },
  {
    name: "oat bran",
    aliases: ["oatbran", "raw oat bran"],
    source: "Mornflake Oatbran label (5010026512840). Took wheat bran, 186 kcal",
    per_100g: row(364, 16, 48.2, 7.6, 19.4, 1.5, 8, 1.3),
  },
  {
    name: "coconut aminos",
    aliases: ["coconut aminos sauce", "coconut amino sauce"],
    source: "Natural coconut amino sauce label (9351450009770). Took desiccated coconut",
    per_100g: row(132, 2, 32.3, 0, 0, 28.7, 1300, 0),
  },
  {
    name: "thai curry paste",
    aliases: ["red curry paste", "thai red curry paste", "green curry paste", "thai green curry paste", "yellow curry paste", "thai yellow curry paste", "massaman curry paste", "panang curry paste"],
    source: "Lidl Thai Red Curry Paste label (4056489896036). Took a homemade bean curry",
    per_100g: row(130, 1.1, 9.2, 9.6, 1.1, 4.6, 1720, 0.7),
  },
  {
    name: "biscoff spread",
    aliases: ["lotus biscoff spread", "cookie butter", "speculoos spread", "biscoff", "smooth biscoff spread"],
    source: "Lotus Biscoff Smooth Spread label (5410126116953)",
    per_100g: row(584, 2.9, 57, 38.1, 0.8, 36.8, 216, 7.6),
  },
  {
    name: "cacao nibs",
    aliases: ["raw cacao nibs", "cocoa nibs"],
    source: "Naturya Organic Cacao Nibs label (5060238480031)",
    per_100g: row(633, 13, 15, 56, 10, 0.7, 8, 33),
  },
  {
    name: "cauliflower rice",
    aliases: ["riced cauliflower", "frozen cauliflower rice"],
    source: "Tesco Cauliflower Rice label (5057373891075)",
    per_100g: row(24, 2.3, 2.6, 0.3, 4, 2.4, 24, 0.1),
  },
  {
    name: "jackfruit in water",
    aliases: ["jackfruit", "young jackfruit", "green jackfruit", "canned jackfruit", "tinned jackfruit", "canned young jackfruit", "shredded jackfruit", "young green jackfruit", "canned green jackfruit"],
    source: "Tesco Jackfruit in Water label (5057753914882)",
    per_100g: row(20, 1, 1, 0.3, 4.7, 0.3, 4, 0.1),
  },
  {
    name: "halo top ice cream",
    aliases: ["halo top", "protein ice cream", "low calorie ice cream", "high protein ice cream"],
    source: "Halo Top Gooey Brownie label (5056285800151). Took ordinary ice cream, 340 kcal",
    per_100g: row(127, 4.5, 20, 3.8, 0, 11, 224, 2.2),
  },
  {
    name: "sweet potato fries",
    aliases: ["sweet potato chip", "sweet potato wedges frozen", "frozen sweet potato fries", "oven baked sweet potato fries"],
    source: "Tesco Sweet Potato Chips label (5053947703836). Was 525 kcal and 28 g fat",
    per_100g: row(175, 3, 26.2, 5.5, 4.5, 15.8, 200, 0.6),
  },

  // --- USDA SR Legacy figures read from nutritionvalue.org, worked back to 100 g ---
  {
    name: "provolone",
    aliases: ["provolone cheese", "provolone slice", "provolone cheese slice"],
    source: "USDA SR Legacy, Cheese, provolone",
    per_100g: row(351, 25.6, 2.1, 26.6, 0, 0.6, 727, 17.1),
    micros: {
      vitamin_a_mcg: 236, vitamin_c_mg: 0, vitamin_d_mcg: 0.5, vitamin_b12_mcg: 1.46, folate_mcg: 10, iron_mg: 0.52,
      calcium_mg: 756, zinc_mg: 3.23, magnesium_mg: 28, potassium_mg: 138, selenium_mcg: 14.5,
    },
  },
  {
    name: "buttermilk",
    aliases: ["cultured buttermilk", "low fat buttermilk", "lowfat buttermilk"],
    source: "USDA SR Legacy, Milk, buttermilk, fluid, cultured, lowfat",
    per_100g: row(40, 3.3, 4.8, 1.1, 0, 4.8, 148, 0.7),
    micros: {
      vitamin_a_mcg: 14, vitamin_c_mg: 1, vitamin_d_mcg: 0, vitamin_b12_mcg: 0.22, folate_mcg: 5, iron_mg: 0.05,
      calcium_mg: 116, zinc_mg: 0.42, magnesium_mg: 11, potassium_mg: 151, selenium_mcg: 2,
    },
  },
  {
    name: "clams",
    aliases: ["clam", "clam meat", "littleneck clam", "canned clams", "baby clams"],
    source: "USDA SR Legacy, Mollusks, clam, mixed species, raw",
    per_100g: row(86, 14.7, 3.6, 1, 0, 0, 601, 0.2),
    micros: {
      vitamin_a_mcg: 89, vitamin_c_mg: 0, vitamin_d_mcg: 0, vitamin_b12_mcg: 11.3, folate_mcg: 5, iron_mg: 1.62,
      calcium_mg: 39, zinc_mg: 0.51, magnesium_mg: 19, potassium_mg: 46, selenium_mcg: 30.6,
    },
  },
  {
    name: "mahi mahi",
    aliases: ["mahi-mahi", "mahimahi", "mahi mahi fillet", "dolphinfish"],
    source: "USDA SR Legacy, Fish, mahimahi, raw",
    per_100g: row(85, 18.5, 0, 0.7, 0, 0, 88, 0.2),
    micros: {
      vitamin_a_mcg: 54, vitamin_c_mg: 0, vitamin_b12_mcg: 0.6, folate_mcg: 5, iron_mg: 1.13,
      calcium_mg: 15, zinc_mg: 0.46, magnesium_mg: 31, potassium_mg: 416, selenium_mcg: 36.5,
    },
  },
  {
    name: "dried cranberries",
    aliases: ["craisins", "sweetened dried cranberries", "dried sweetened cranberries"],
    source: "USDA SR Legacy, Cranberries, dried, sweetened",
    per_100g: row(308, 0.2, 77.5, 1.1, 5.3, 72.6, 5, 0.1),
    micros: {
      ...PLANT, vitamin_a_mcg: 2, vitamin_c_mg: 0.2, folate_mcg: 0, iron_mg: 0.4, calcium_mg: 10, zinc_mg: 0.1,
      magnesium_mg: 5, potassium_mg: 50, selenium_mcg: 0.6,
    },
  },
  {
    name: "onion rings",
    aliases: ["battered onion rings", "onion ring", "beer battered onion rings"],
    source: "Asda Party Battered Onion Rings label (5054070479797). Took plain baked onion, 43 kcal",
    per_100g: row(229, 3.2, 34, 8.3, 2.7, 6.2, 224, 0.9),
  },
  {
    name: "basa fillet",
    aliases: ["basa", "pangasius", "river cobbler", "vietnamese river cobbler"],
    source: "Sainsbury's Basa Fillets label (00485845)",
    per_100g: row(85, 19, 0.4, 0.8, 0.4, 0.1, 0, 0.3),
  },
  {
    name: "manchego",
    aliases: ["manchego cheese"],
    source: "Tesco Manchego Cheese label (5052910900708)",
    per_100g: row(454, 24, 1.5, 39, 0.4, 0.4, 996, 27.7),
  },
  {
    name: "cooked seafood mix",
    aliases: ["seafood mix", "mixed seafood", "cooked mixed seafood", "seafood selection", "frozen seafood mix"],
    source: "Iceland Cooked Seafood Mix label (0630128635015)",
    per_100g: row(88, 15.1, 3.8, 1.4, 0.1, 0.2, 197, 0.4),
  },
  {
    name: "12% fat beef mince",
    aliases: ["beef mince 12% fat", "12% beef mince", "beef mince 12%", "lean beef mince 12% fat", "10% fat beef mince", "beef mince 10% fat", "10% beef mince", "beef mince 10%", "90% lean beef mince"],
    source: "Marks & Spencer British beef 12% fat mince label (00778985). Took ordinary mince, 225 kcal",
    per_100g: row(183, 19.6, 0, 11.6, 0, 0, 40, 4.3),
  },
];

const BY_NAME = new Map<string, WorldFood>();
for (const food of WORLD_FOODS) {
  for (const name of [food.name, ...food.aliases]) {
    const key = everydayNameKey(name);
    const taken = BY_NAME.get(key);
    if (taken && taken !== food) throw new Error(`world-foods: "${name}" is listed for both ${taken.name} and ${food.name}`);
    BY_NAME.set(key, food);
  }
}

/** The row for a whole name listed above, or null. */
export function findWorldFood(name: string): WorldFood | null {
  return findByEverydayName(BY_NAME, name);
}

/** That row's name in the local nutrition table, or null. */
export function worldFoodName(name: string): string | null {
  return findWorldFood(name)?.name ?? null;
}
