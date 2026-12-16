import type { NutritionLookupEntry } from "@/types";
import { NUTRITION_DB_UK_EXPANSION } from "@/lib/nutrition/nutrition-db-uk-expansion";
import { WORLD_FOODS } from "@/lib/nutrition/world-foods";
import { NUTRITION_DB_UK_EXPANSION_PART2 } from "@/lib/nutrition/nutrition-db-uk-expansion-part2";

function mergeNutritionEntriesUnique(
  core: NutritionLookupEntry[],
  extra: NutritionLookupEntry[],
): NutritionLookupEntry[] {
  const seen = new Set(core.map((e) => e.name.toLowerCase().trim()));
  const out = [...core];
  for (const entry of extra) {
    const k = entry.name.toLowerCase().trim();
    if (!seen.has(k)) {
      seen.add(k);
      out.push(entry);
    }
  }
  return out;
}

/** Expanded USDA-style seed data; use normalized lowercase names for matching. */
const NUTRITION_DB_CORE: NutritionLookupEntry[] = [
  // Raw, skinless (CoFID light meat raw 118/23/2.8; USDA raw 120/22.5/2.6). Was the cooked figure, 165/31.
  {
    name: "chicken breast",
    per_100g: {
      calories: 120,
      protein_g: 22.5,
      carbs_g: 0,
      fat_g: 2.6,
      fibre_g: 0,
      sugar_g: 0,
      sodium_mg: 74,
      saturated_fat_g: 1.0,
    },
  },
  {
    name: "flour tortilla",
    typical_piece_g: 40,
    per_100g: {
      calories: 174,
      protein_g: 5.7,
      carbs_g: 30,
      fat_g: 3.5,
      fibre_g: 2,
      sugar_g: 1,
      sodium_mg: 420,
      saturated_fat_g: 0.8,
    },
  },
  {
    name: "salmon",
    per_100g: {
      calories: 208,
      protein_g: 20,
      carbs_g: 0,
      fat_g: 13,
      fibre_g: 0,
      sugar_g: 0,
      sodium_mg: 59,
      saturated_fat_g: 3.1,
    },
  },
  {
    name: "egg",
    typical_piece_g: 50,
    per_100g: {
      calories: 143,
      protein_g: 12.6,
      carbs_g: 0.7,
      fat_g: 9.5,
      fibre_g: 0,
      sugar_g: 0.4,
      sodium_mg: 142,
      saturated_fat_g: 3.1,
    },
  },
  // Dry, as bought (CoFID white rice raw ≈ 351–355). Was the boiled figure, 130.
  {
    name: "rice",
    per_100g: {
      calories: 355,
      protein_g: 7.5,
      carbs_g: 79.0,
      fat_g: 0.8,
      fibre_g: 1.3,
      sugar_g: 0.1,
      sodium_mg: 2,
      saturated_fat_g: 0.2,
    },
  },
  {
    name: "oats",
    per_100g: {
      calories: 389,
      protein_g: 16.9,
      carbs_g: 66.3,
      fat_g: 6.9,
      fibre_g: 10.6,
      sugar_g: 0.9,
      sodium_mg: 2,
      saturated_fat_g: 1.2,
    },
  },
  {
    name: "broccoli",
    per_100g: {
      calories: 34,
      protein_g: 2.8,
      carbs_g: 6.6,
      fat_g: 0.4,
      fibre_g: 2.6,
      sugar_g: 1.7,
      sodium_mg: 33,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "spinach",
    per_100g: {
      calories: 23,
      protein_g: 2.9,
      carbs_g: 3.6,
      fat_g: 0.4,
      fibre_g: 2.2,
      sugar_g: 0.4,
      sodium_mg: 79,
      saturated_fat_g: 0.1,
    },
  },
  {
    name: "banana",
    typical_piece_g: 118,
    per_100g: {
      calories: 89,
      protein_g: 1.1,
      carbs_g: 22.8,
      fat_g: 0.3,
      fibre_g: 2.6,
      sugar_g: 12.2,
      sodium_mg: 1,
      saturated_fat_g: 0.1,
    },
  },
  {
    name: "apple",
    typical_piece_g: 182,
    per_100g: {
      calories: 52,
      protein_g: 0.3,
      carbs_g: 13.8,
      fat_g: 0.2,
      fibre_g: 2.4,
      sugar_g: 10.4,
      sodium_mg: 1,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "avocado",
    typical_piece_g: 201,
    per_100g: {
      calories: 160,
      protein_g: 2,
      carbs_g: 8.5,
      fat_g: 14.7,
      fibre_g: 6.7,
      sugar_g: 0.7,
      sodium_mg: 7,
      saturated_fat_g: 2.1,
    },
  },
  {
    name: "olive oil",
    per_100g: {
      calories: 884,
      protein_g: 0,
      carbs_g: 0,
      fat_g: 100,
      fibre_g: 0,
      sugar_g: 0,
      sodium_mg: 2,
      saturated_fat_g: 13.8,
    },
  },
  {
    name: "milk",
    per_100g: {
      calories: 61,
      protein_g: 3.2,
      carbs_g: 4.8,
      fat_g: 3.3,
      fibre_g: 0,
      sugar_g: 5.1,
      sodium_mg: 43,
      saturated_fat_g: 1.9,
    },
  },
  // Dry, as bought (white dried pasta raw). Was the boiled figure, 158.
  {
    name: "pasta",
    per_100g: {
      calories: 350,
      protein_g: 12.0,
      carbs_g: 71.0,
      fat_g: 1.5,
      fibre_g: 3.0,
      sugar_g: 2.7,
      sodium_mg: 3,
      saturated_fat_g: 0.3,
    },
  },
  {
    name: "parmesan",
    per_100g: {
      calories: 431,
      protein_g: 38,
      carbs_g: 4.1,
      fat_g: 29,
      fibre_g: 0,
      sugar_g: 0.9,
      sodium_mg: 1529,
      saturated_fat_g: 19,
    },
  },
  {
    name: "cream",
    per_100g: {
      calories: 340,
      protein_g: 2.1,
      carbs_g: 3,
      fat_g: 36.1,
      fibre_g: 0,
      sugar_g: 3,
      sodium_mg: 25,
      saturated_fat_g: 22.5,
    },
  },
  {
    name: "butter",
    per_100g: {
      calories: 717,
      protein_g: 0.9,
      carbs_g: 0.1,
      fat_g: 81.1,
      fibre_g: 0,
      sugar_g: 0.1,
      sodium_mg: 11,
      saturated_fat_g: 51.4,
    },
  },
  {
    name: "garlic",
    per_100g: {
      calories: 149,
      protein_g: 6.4,
      carbs_g: 33.1,
      fat_g: 0.5,
      fibre_g: 2.1,
      sugar_g: 1,
      sodium_mg: 17,
      saturated_fat_g: 0.1,
    },
  },
  {
    name: "greek yogurt",
    per_100g: {
      calories: 59,
      protein_g: 10.3,
      carbs_g: 3.6,
      fat_g: 0.4,
      fibre_g: 0,
      sugar_g: 3.2,
      sodium_mg: 36,
      saturated_fat_g: 0.1,
    },
  },
  {
    name: "cheddar cheese",
    per_100g: {
      calories: 402,
      protein_g: 25,
      carbs_g: 1.3,
      fat_g: 33.1,
      fibre_g: 0,
      sugar_g: 0.5,
      sodium_mg: 621,
      saturated_fat_g: 21.1,
    },
  },
  {
    name: "tomato",
    typical_piece_g: 123,
    per_100g: {
      calories: 18,
      protein_g: 0.9,
      carbs_g: 3.9,
      fat_g: 0.2,
      fibre_g: 1.2,
      sugar_g: 2.6,
      sodium_mg: 5,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "onion",
    typical_piece_g: 110,
    per_100g: {
      calories: 40,
      protein_g: 1.1,
      carbs_g: 9.3,
      fat_g: 0.1,
      fibre_g: 1.7,
      sugar_g: 4.2,
      sodium_mg: 4,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "potato",
    typical_piece_g: 150,
    per_100g: {
      calories: 77,
      protein_g: 2,
      carbs_g: 17.6,
      fat_g: 0.1,
      fibre_g: 2.2,
      sugar_g: 0.8,
      sodium_mg: 6,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "sweet potato",
    typical_piece_g: 130,
    per_100g: {
      calories: 86,
      protein_g: 1.6,
      carbs_g: 20.1,
      fat_g: 0.1,
      fibre_g: 3,
      sugar_g: 4.2,
      sodium_mg: 55,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "lentils",
    per_100g: {
      calories: 116,
      protein_g: 9,
      carbs_g: 20.1,
      fat_g: 0.4,
      fibre_g: 7.9,
      sugar_g: 1.8,
      sodium_mg: 2,
      saturated_fat_g: 0.1,
    },
  },
  {
    name: "chickpeas",
    per_100g: {
      calories: 164,
      protein_g: 8.9,
      carbs_g: 27.4,
      fat_g: 2.6,
      fibre_g: 7.6,
      sugar_g: 4.8,
      sodium_mg: 7,
      saturated_fat_g: 0.3,
    },
  },
  {
    name: "bread",
    typical_slice_g: 35,
    per_100g: {
      calories: 265,
      protein_g: 9,
      carbs_g: 49,
      fat_g: 3.2,
      fibre_g: 2.7,
      sugar_g: 5,
      sodium_mg: 491,
      saturated_fat_g: 0.6,
    },
  },
  {
    name: "orange",
    typical_piece_g: 131,
    per_100g: {
      calories: 47,
      protein_g: 0.9,
      carbs_g: 11.8,
      fat_g: 0.1,
      fibre_g: 2.4,
      sugar_g: 9.4,
      sodium_mg: 0,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "pear",
    typical_piece_g: 178,
    per_100g: {
      calories: 57,
      protein_g: 0.4,
      carbs_g: 15.2,
      fat_g: 0.1,
      fibre_g: 3.1,
      sugar_g: 9.8,
      sodium_mg: 1,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "peach",
    typical_piece_g: 150,
    per_100g: {
      calories: 39,
      protein_g: 0.9,
      carbs_g: 9.5,
      fat_g: 0.3,
      fibre_g: 1.5,
      sugar_g: 8.4,
      sodium_mg: 0,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "plum",
    typical_piece_g: 66,
    per_100g: {
      calories: 46,
      protein_g: 0.7,
      carbs_g: 11.4,
      fat_g: 0.3,
      fibre_g: 1.4,
      sugar_g: 9.9,
      sodium_mg: 0,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "kiwi",
    typical_piece_g: 76,
    per_100g: {
      calories: 61,
      protein_g: 1.1,
      carbs_g: 14.7,
      fat_g: 0.5,
      fibre_g: 3,
      sugar_g: 9,
      sodium_mg: 5,
      saturated_fat_g: 0.1,
    },
  },
  // USDA SR Legacy "Mango, dried, sweetened" (FDC 169091), carbohydrate less
  // fibre. CoFID has no dried mango; "dried mango" was costed as fresh (48 kcal
  // per 100 g). Before "mango" so partial matches find it first.
  {
    name: "dried mango",
    per_100g: {
      calories: 319,
      protein_g: 2.45,
      carbs_g: 76.2,
      fat_g: 1.18,
      fibre_g: 2.4,
      sugar_g: 66.3,
      sodium_mg: 162,
      saturated_fat_g: 0.29,
    },
  },
  {
    name: "mango",
    typical_piece_g: 207,
    per_100g: {
      calories: 60,
      protein_g: 0.8,
      carbs_g: 15,
      fat_g: 0.4,
      fibre_g: 1.6,
      sugar_g: 13.7,
      sodium_mg: 1,
      saturated_fat_g: 0.1,
    },
  },
  {
    name: "strawberry",
    typical_piece_g: 12,
    per_100g: {
      calories: 32,
      protein_g: 0.7,
      carbs_g: 7.7,
      fat_g: 0.3,
      fibre_g: 2,
      sugar_g: 4.9,
      sodium_mg: 1,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "blueberry",
    per_100g: {
      calories: 57,
      protein_g: 0.7,
      carbs_g: 14.5,
      fat_g: 0.3,
      fibre_g: 2.4,
      sugar_g: 10,
      sodium_mg: 1,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "raspberry",
    per_100g: {
      calories: 52,
      protein_g: 1.2,
      carbs_g: 11.9,
      fat_g: 0.7,
      fibre_g: 6.5,
      sugar_g: 4.4,
      sodium_mg: 1,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "watermelon",
    typical_piece_g: 286,
    per_100g: {
      calories: 30,
      protein_g: 0.6,
      carbs_g: 7.6,
      fat_g: 0.2,
      fibre_g: 0.4,
      sugar_g: 6.2,
      sodium_mg: 1,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "grapes",
    typical_piece_g: 5,
    per_100g: {
      calories: 69,
      protein_g: 0.7,
      carbs_g: 18.1,
      fat_g: 0.2,
      fibre_g: 0.9,
      sugar_g: 15.5,
      sodium_mg: 2,
      saturated_fat_g: 0.1,
    },
  },
  {
    name: "pineapple",
    typical_piece_g: 905,
    per_100g: {
      calories: 50,
      protein_g: 0.5,
      carbs_g: 13.1,
      fat_g: 0.1,
      fibre_g: 1.4,
      sugar_g: 9.9,
      sodium_mg: 1,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "lemon",
    typical_piece_g: 84,
    per_100g: {
      calories: 29,
      protein_g: 1.1,
      carbs_g: 9.3,
      fat_g: 0.3,
      fibre_g: 2.8,
      sugar_g: 2.5,
      sodium_mg: 2,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "lime",
    typical_piece_g: 67,
    per_100g: {
      calories: 30,
      protein_g: 0.7,
      carbs_g: 10.5,
      fat_g: 0.2,
      fibre_g: 2.8,
      sugar_g: 1.7,
      sodium_mg: 2,
      saturated_fat_g: 0.0,
    },
  },
  // Raw (CoFID turkey light meat raw). Was the cooked figure, 135/30.
  {
    name: "turkey breast",
    per_100g: {
      calories: 105,
      protein_g: 24.4,
      carbs_g: 0,
      fat_g: 0.8,
      fibre_g: 0,
      sugar_g: 0,
      sodium_mg: 50,
      saturated_fat_g: 0.3,
    },
  },
  // Raw, standard (CoFID). 26 g protein was a cooked figure.
  {
    name: "beef mince",
    per_100g: {
      calories: 225,
      protein_g: 19.7,
      carbs_g: 0,
      fat_g: 16.2,
      fibre_g: 0,
      sugar_g: 0,
      sodium_mg: 72,
      saturated_fat_g: 7,
    },
  },
  {
    name: "pork chop",
    per_100g: {
      calories: 231,
      protein_g: 24,
      carbs_g: 0,
      fat_g: 14,
      fibre_g: 0,
      sugar_g: 0,
      sodium_mg: 62,
      saturated_fat_g: 5,
    },
  },
  {
    name: "tuna",
    per_100g: {
      calories: 132,
      protein_g: 28,
      carbs_g: 0,
      fat_g: 1.3,
      fibre_g: 0,
      sugar_g: 0,
      sodium_mg: 47,
      saturated_fat_g: 0.4,
    },
  },
  {
    name: "shrimp",
    per_100g: {
      calories: 99,
      protein_g: 24,
      carbs_g: 0.2,
      fat_g: 0.3,
      fibre_g: 0,
      sugar_g: 0,
      sodium_mg: 111,
      saturated_fat_g: 0.1,
    },
  },
  {
    name: "cod",
    per_100g: {
      calories: 82,
      protein_g: 18,
      carbs_g: 0,
      fat_g: 0.7,
      fibre_g: 0,
      sugar_g: 0,
      sodium_mg: 78,
      saturated_fat_g: 0.1,
    },
  },
  {
    name: "tofu",
    per_100g: {
      calories: 76,
      protein_g: 8,
      carbs_g: 1.9,
      fat_g: 4.8,
      fibre_g: 0.3,
      sugar_g: 0.6,
      sodium_mg: 7,
      saturated_fat_g: 0.7,
    },
  },
  {
    name: "tempeh",
    per_100g: {
      calories: 193,
      protein_g: 19,
      carbs_g: 9,
      fat_g: 11,
      fibre_g: 6,
      sugar_g: 0,
      sodium_mg: 9,
      saturated_fat_g: 1.6,
    },
  },
  // Dry, as bought (CoFID Quinoa, raw). Was the cooked figure, 120.
  {
    name: "quinoa",
    per_100g: {
      calories: 309,
      protein_g: 13.8,
      carbs_g: 55.7,
      fat_g: 5.4,
      fibre_g: 7.0,
      sugar_g: 2.0,
      sodium_mg: 5,
      saturated_fat_g: 0.6,
    },
  },
  // Dry, as bought (CoFID Couscous, plain, raw). Was the cooked figure, 112.
  {
    name: "couscous",
    per_100g: {
      calories: 364,
      protein_g: 12.0,
      carbs_g: 72.0,
      fat_g: 0.6,
      fibre_g: 5.0,
      sugar_g: 0.2,
      sodium_mg: 10,
      saturated_fat_g: 0.1,
    },
  },
  // USDA 173735 Beans, black, mature seeds, cooked, boiled, without salt. Carbohydrate is
  // USDA's 23.7 g less its 8.7 g fibre.
  {
    name: "black beans",
    per_100g: {
      calories: 132,
      protein_g: 8.9,
      carbs_g: 15,
      fat_g: 0.5,
      fibre_g: 8.7,
      sugar_g: 0.3,
      sodium_mg: 1,
      saturated_fat_g: 0.1,
    },
  },
  {
    name: "kidney beans",
    per_100g: {
      calories: 127,
      protein_g: 8.7,
      carbs_g: 22.8,
      fat_g: 0.5,
      fibre_g: 6.4,
      sugar_g: 0.3,
      sodium_mg: 2,
      saturated_fat_g: 0.1,
    },
  },
  {
    name: "lettuce",
    per_100g: {
      calories: 15,
      protein_g: 1.4,
      carbs_g: 2.9,
      fat_g: 0.2,
      fibre_g: 1.3,
      sugar_g: 0.8,
      sodium_mg: 28,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "cucumber",
    per_100g: {
      calories: 15,
      protein_g: 0.7,
      carbs_g: 3.6,
      fat_g: 0.1,
      fibre_g: 0.5,
      sugar_g: 1.7,
      sodium_mg: 2,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "bell pepper",
    per_100g: {
      calories: 31,
      protein_g: 1,
      carbs_g: 6,
      fat_g: 0.3,
      fibre_g: 2.1,
      sugar_g: 4.2,
      sodium_mg: 4,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "carrot",
    typical_piece_g: 61,
    per_100g: {
      calories: 41,
      protein_g: 0.9,
      carbs_g: 9.6,
      fat_g: 0.2,
      fibre_g: 2.8,
      sugar_g: 4.7,
      sodium_mg: 69,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "celery",
    per_100g: {
      calories: 14,
      protein_g: 0.7,
      carbs_g: 3,
      fat_g: 0.2,
      fibre_g: 1.6,
      sugar_g: 1.3,
      sodium_mg: 80,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "mushroom",
    per_100g: {
      calories: 22,
      protein_g: 3.1,
      carbs_g: 3.3,
      fat_g: 0.3,
      fibre_g: 1,
      sugar_g: 2,
      sodium_mg: 5,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "cauliflower",
    per_100g: {
      calories: 25,
      protein_g: 1.9,
      carbs_g: 5,
      fat_g: 0.3,
      fibre_g: 2,
      sugar_g: 1.9,
      sodium_mg: 30,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "kale",
    per_100g: {
      calories: 35,
      protein_g: 2.9,
      carbs_g: 4.4,
      fat_g: 1.5,
      fibre_g: 4.1,
      sugar_g: 0.8,
      sodium_mg: 53,
      saturated_fat_g: 0.2,
    },
  },
  {
    name: "cabbage",
    per_100g: {
      calories: 25,
      protein_g: 1.3,
      carbs_g: 5.8,
      fat_g: 0.1,
      fibre_g: 2.5,
      sugar_g: 3.2,
      sodium_mg: 18,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "green beans",
    per_100g: {
      calories: 31,
      protein_g: 1.8,
      carbs_g: 7,
      fat_g: 0.1,
      fibre_g: 2.7,
      sugar_g: 3.3,
      sodium_mg: 6,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "asparagus",
    per_100g: {
      calories: 20,
      protein_g: 2.2,
      carbs_g: 3.9,
      fat_g: 0.1,
      fibre_g: 2.1,
      sugar_g: 1.9,
      sodium_mg: 2,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "almonds",
    per_100g: {
      calories: 579,
      protein_g: 21.2,
      carbs_g: 21.6,
      fat_g: 49.9,
      fibre_g: 12.5,
      sugar_g: 4.4,
      sodium_mg: 1,
      saturated_fat_g: 3.8,
    },
  },
  {
    name: "walnuts",
    per_100g: {
      calories: 654,
      protein_g: 15.2,
      carbs_g: 13.7,
      fat_g: 65.2,
      fibre_g: 6.7,
      sugar_g: 2.6,
      sodium_mg: 2,
      saturated_fat_g: 6.1,
    },
  },
  {
    name: "peanut butter",
    per_100g: {
      calories: 588,
      protein_g: 25,
      carbs_g: 20,
      fat_g: 50,
      fibre_g: 6,
      sugar_g: 9.2,
      sodium_mg: 459,
      saturated_fat_g: 10.3,
    },
  },
  // CoFID 13-556 "Houmous"; saturated fat (CoFID gives none) from Tesco's 200g
  // label (320968345). Was 177 kcal, a low-fat recipe.
  {
    name: "hummus",
    per_100g: {
      calories: 307,
      protein_g: 6.8,
      carbs_g: 10.5,
      fat_g: 26.7,
      fibre_g: 4.9,
      sugar_g: 0.6,
      sodium_mg: 410,
      saturated_fat_g: 2.4,
    },
  },
  {
    name: "cottage cheese",
    per_100g: {
      calories: 98,
      protein_g: 11.1,
      carbs_g: 3.4,
      fat_g: 4.3,
      fibre_g: 0,
      sugar_g: 2.7,
      sodium_mg: 364,
      saturated_fat_g: 1.7,
    },
  },
  {
    name: "ricotta",
    per_100g: {
      calories: 174,
      protein_g: 11.3,
      carbs_g: 3,
      fat_g: 13,
      fibre_g: 0,
      sugar_g: 0.3,
      sodium_mg: 84,
      saturated_fat_g: 8.3,
    },
  },
  {
    name: "feta cheese",
    per_100g: {
      calories: 264,
      protein_g: 14.2,
      carbs_g: 4.1,
      fat_g: 21.3,
      fibre_g: 0,
      sugar_g: 4.1,
      sodium_mg: 1116,
      saturated_fat_g: 13.3,
    },
  },
  {
    name: "mozzarella",
    per_100g: {
      calories: 280,
      protein_g: 28,
      carbs_g: 3.1,
      fat_g: 17,
      fibre_g: 0,
      sugar_g: 1,
      sodium_mg: 627,
      saturated_fat_g: 11,
    },
  },
  // CoFID 12-523 "Milk, soya, non-dairy alternative to milk, sweetened, fortified". Was 54 kcal.
  {
    name: "soy milk",
    per_100g: {
      calories: 43,
      protein_g: 3.1,
      carbs_g: 2.5,
      fat_g: 2.4,
      fibre_g: 0.5,
      sugar_g: 2.2,
      sodium_mg: 56,
      saturated_fat_g: 0.4,
    },
  },
  {
    name: "almond milk",
    per_100g: {
      calories: 15,
      protein_g: 0.6,
      carbs_g: 0.6,
      fat_g: 1.2,
      fibre_g: 0.2,
      sugar_g: 0,
      sodium_mg: 63,
      saturated_fat_g: 0.1,
    },
  },
  {
    name: "coconut milk",
    per_100g: {
      calories: 230,
      protein_g: 2.3,
      carbs_g: 5.5,
      fat_g: 23.8,
      fibre_g: 2.2,
      sugar_g: 3.3,
      sodium_mg: 15,
      saturated_fat_g: 21.1,
    },
  },
  {
    name: "honey",
    per_100g: {
      calories: 304,
      protein_g: 0.3,
      carbs_g: 82.4,
      fat_g: 0,
      fibre_g: 0.2,
      sugar_g: 82.1,
      sodium_mg: 4,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "mayonnaise",
    per_100g: {
      calories: 680,
      protein_g: 1,
      carbs_g: 0.6,
      fat_g: 75,
      fibre_g: 0,
      sugar_g: 0.6,
      sodium_mg: 635,
      saturated_fat_g: 11.7,
    },
  },
  {
    name: "mustard",
    per_100g: {
      calories: 66,
      protein_g: 4.4,
      carbs_g: 5.8,
      fat_g: 4,
      fibre_g: 4,
      sugar_g: 0.9,
      sodium_mg: 1135,
      saturated_fat_g: 0.3,
    },
  },
  {
    name: "soy sauce",
    per_100g: {
      calories: 53,
      protein_g: 8.1,
      carbs_g: 4.9,
      fat_g: 0.1,
      fibre_g: 0.8,
      sugar_g: 0.4,
      sodium_mg: 5493,
      saturated_fat_g: 0.0,
    },
  },
  {
    name: "corn",
    typical_piece_g: 103,
    per_100g: {
      calories: 86,
      protein_g: 3.3,
      carbs_g: 18.7,
      fat_g: 1.4,
      fibre_g: 2,
      sugar_g: 6.3,
      sodium_mg: 15,
      saturated_fat_g: 0.2,
    },
  },
  {
    name: "peas",
    per_100g: {
      calories: 81,
      protein_g: 5.4,
      carbs_g: 14.5,
      fat_g: 0.4,
      fibre_g: 5.7,
      sugar_g: 5.7,
      sodium_mg: 5,
      saturated_fat_g: 0.1,
    },
  },
  {
    name: "granola",
    per_100g: {
      calories: 471,
      protein_g: 10,
      carbs_g: 64,
      fat_g: 20,
      fibre_g: 5,
      sugar_g: 28,
      sodium_mg: 26,
      saturated_fat_g: 4,
    },
  },
  {
    name: "protein powder",
    per_100g: {
      calories: 400,
      protein_g: 80,
      carbs_g: 6,
      fat_g: 7,
      fibre_g: 2,
      sugar_g: 2,
      sodium_mg: 200,
      saturated_fat_g: 3,
    },
  },
  // --- Foods CoFID has no row for, or files where a bare name can't reach. ---
  // Each one used to fall through to a wrong food (15 Nov 2026): the sources are noted.
  // CoFID 13-559 "Beans, butter, canned, re-heated, drained". Without this entry the
  // local fallback for "butter beans" was "butter" (717 kcal/100 g).
  {
    name: "butter beans",
    per_100g: {
      calories: 77,
      protein_g: 5.9,
      carbs_g: 13,
      fat_g: 0.5,
      fibre_g: 4.6,
      sugar_g: 1.1,
      sodium_mg: 0,
      saturated_fat_g: 0.1,
    },
  },
  // Fat-free Greek-style strained yoghurt, UK label (Fage Total 0%). CoFID's only
  // fat-free yogurt is unstrained (5.4 g protein), half the protein of strained.
  {
    name: "fat free greek yoghurt",
    per_100g: {
      calories: 54,
      protein_g: 10.3,
      carbs_g: 3,
      fat_g: 0,
      fibre_g: 0,
      sugar_g: 3,
      sodium_mg: 40,
      saturated_fat_g: 0,
    },
  },
  // Low-fat (2%) Greek-style strained yoghurt, UK label (Fage Total 2%).
  {
    name: "low fat greek yoghurt",
    per_100g: {
      calories: 70,
      protein_g: 9.9,
      carbs_g: 3,
      fat_g: 2,
      fibre_g: 0,
      sugar_g: 3,
      sodium_mg: 40,
      saturated_fat_g: 1.3,
    },
  },
  // Tesco wholemeal pitta label (241 kcal, 10.3 g protein, 1.2 g fat, 9.7 g fibre,
  // 0.59 g salt); carbs and sugars from the same product, and the macros add up to
  // the stated energy. CoFID has white pitta only.
  {
    name: "wholemeal pitta",
    typical_piece_g: 56,
    per_100g: {
      calories: 241,
      protein_g: 10.3,
      carbs_g: 42.3,
      fat_g: 1.2,
      fibre_g: 9.7,
      sugar_g: 2.8,
      sodium_mg: 236,
      saturated_fat_g: 0.2,
    },
  },
  // Dry, as bought. CoFID has no wholewheat noodle; its dry wholewheat spaghetti
  // (11-718) is the same wholewheat flour and water, and sits within the range of
  // UK wholewheat noodle labels (about 340–360 kcal dry). "noodles" in this table
  // is a cooked figure, which costed dry noodles at under half their energy.
  {
    name: "wholewheat noodles",
    per_100g: {
      calories: 329,
      protein_g: 12.6,
      carbs_g: 68.3,
      fat_g: 2.5,
      fibre_g: 11.7,
      sugar_g: 3.9,
      sodium_mg: 3,
      saturated_fat_g: 0.4,
    },
  },
  // Cooked staples, reached only by names that say cooked, boiled, steamed or
  // leftover (cookedStapleEntry in lookup.ts). The bare names are dry.
  // CoFID 11-862 "Rice, white, long grain, boiled in unsalted water".
  {
    name: "cooked rice",
    per_100g: {
      calories: 131,
      protein_g: 2.8,
      carbs_g: 31.1,
      fat_g: 0.4,
      fibre_g: 0.5,
      sugar_g: 0,
      sodium_mg: 11,
      saturated_fat_g: 0.09,
    },
  },
  // CoFID 11-869 "Rice, brown, wholegrain, boiled in unsalted water".
  {
    name: "cooked brown rice",
    per_100g: {
      calories: 132,
      protein_g: 3.6,
      carbs_g: 29.2,
      fat_g: 0.9,
      fibre_g: 1.5,
      sugar_g: 0.1,
      sodium_mg: 4,
      saturated_fat_g: 0.17,
    },
  },
  // CoFID 11-858 "Rice, white, basmati, boiled in unsalted water".
  {
    name: "cooked basmati rice",
    per_100g: {
      calories: 117,
      protein_g: 2.8,
      carbs_g: 26.5,
      fat_g: 0.7,
      fibre_g: 0.6,
      sugar_g: 0,
      sodium_mg: 4,
      saturated_fat_g: 0.16,
    },
  },
  // CoFID 11-1129 "Pasta, white, dried, boiled in unsalted water".
  {
    name: "cooked pasta",
    per_100g: {
      calories: 169,
      protein_g: 5.5,
      carbs_g: 37.2,
      fat_g: 0.8,
      fibre_g: 2.5,
      sugar_g: 1.1,
      sodium_mg: 1,
      saturated_fat_g: 0.11,
    },
  },
  // CoFID 11-723 "Pasta, wholewheat, spaghetti, dried, boiled in unsalted water".
  {
    name: "cooked wholewheat pasta",
    per_100g: {
      calories: 134,
      protein_g: 5.2,
      carbs_g: 27.5,
      fat_g: 1.1,
      fibre_g: 4.2,
      sugar_g: 0,
      sodium_mg: 5,
      saturated_fat_g: 0.17,
    },
  },
  // CoFID 11-941 "Noodles, egg, fine, dried, boiled in unsalted water".
  {
    name: "cooked egg noodles",
    per_100g: {
      calories: 129,
      protein_g: 4.7,
      carbs_g: 27.5,
      fat_g: 0.8,
      fibre_g: 2.3,
      sugar_g: 0,
      sodium_mg: 109,
      saturated_fat_g: 0.12,
    },
  },
  // CoFID 11-725 "Noodles, rice, fine, dried, boiled in unsalted water".
  {
    name: "cooked rice noodles",
    per_100g: {
      calories: 89,
      protein_g: 1.9,
      carbs_g: 21.3,
      fat_g: 0.2,
      fibre_g: 1.1,
      sugar_g: 0,
      sodium_mg: 4,
      saturated_fat_g: 0.05,
    },
  },
  // CoFID 11-902 "Couscous, plain, cooked".
  {
    name: "cooked couscous",
    per_100g: {
      calories: 178,
      protein_g: 7.2,
      carbs_g: 37.5,
      fat_g: 1,
      fibre_g: 2.2,
      sugar_g: 1,
      sodium_mg: 4,
      saturated_fat_g: 0.18,
    },
  },
  // USDA SR Legacy "Quinoa, cooked" (FDC 168917), carbohydrate less fibre.
  // CoFID has raw quinoa only, so "cooked quinoa" was costed raw (309 kcal).
  {
    name: "cooked quinoa",
    per_100g: {
      calories: 120,
      protein_g: 4.4,
      carbs_g: 18.5,
      fat_g: 1.92,
      fibre_g: 2.8,
      sugar_g: 0.87,
      sodium_mg: 7,
      saturated_fat_g: 0.23,
    },
  },
  // USDA SR Legacy "Bulgur, cooked" (FDC 170287), carbohydrate less fibre.
  // CoFID has raw bulgur only, so "cooked bulgur wheat" was costed raw (352 kcal).
  {
    name: "cooked bulgur wheat",
    per_100g: {
      calories: 83,
      protein_g: 3.08,
      carbs_g: 14.1,
      fat_g: 0.24,
      fibre_g: 4.5,
      sugar_g: 0.1,
      sodium_mg: 5,
      saturated_fat_g: 0.04,
    },
  },
  // CoFID 13-317 "Peppers, capsicum, chilli, red, raw". CoFID gives no fibre
  // figure, so 0; the macros account for the 26 kcal without it.
  {
    name: "fresh red chilli",
    per_100g: {
      calories: 26,
      protein_g: 1.8,
      carbs_g: 4.2,
      fat_g: 0.3,
      fibre_g: 0,
      sugar_g: 4.2,
      sodium_mg: 12,
      saturated_fat_g: 0.01,
    },
  },
  // CoFID 13-316 "Peppers, capsicum, chilli, green, raw". No fibre or
  // saturated fat figure in CoFID, so 0.
  {
    name: "fresh green chilli",
    per_100g: {
      calories: 20,
      protein_g: 2.9,
      carbs_g: 0.7,
      fat_g: 0.6,
      fibre_g: 0,
      sugar_g: 0.7,
      sodium_mg: 7,
      saturated_fat_g: 0,
    },
  },
  // CoFID 12-548 "Cheese, Cheddar type, '30% less fat'". "Reduced fat" on a UK
  // cheddar label means at least 30% less fat than standard.
  {
    name: "reduced fat cheddar",
    per_100g: {
      calories: 314,
      protein_g: 27.9,
      carbs_g: 0.8,
      fat_g: 22.1,
      fibre_g: 0,
      sugar_g: 0.1,
      sodium_mg: 720,
      saturated_fat_g: 13.8,
    },
  },
  // Tesco Borlotti Beans In Water 400 g (drained 246 g), label per 100 g "as
  // sold, drained" (tesco.com product 262489966, read 16 Nov 2026). Salt <0.01 g,
  // so sodium is under 4 mg. CoFID has no borlotti beans, and its other bean
  // varieties are different foods. Like every bare pulse name, this is the tin.
  {
    name: "borlotti beans",
    per_100g: {
      calories: 101,
      protein_g: 7.3,
      carbs_g: 13.2,
      fat_g: 0.6,
      fibre_g: 6.9,
      sugar_g: 0.4,
      sodium_mg: 4,
      saturated_fat_g: 0.1,
    },
  },
  // USDA SR Legacy "Beans, cranberry (roman), mature seeds, raw" (FDC 175189):
  // borlotti are cranberry beans. Carbohydrate is less fibre (60 − 24.7); USDA
  // has no sugars figure, so 0. UK supermarkets sell borlotti only in tins, and
  // "dried borlotti beans" found the tin row (101 kcal). After "borlotti
  // beans", so bare "borlotti" still finds the tin.
  {
    name: "dried borlotti beans",
    per_100g: {
      calories: 335,
      protein_g: 23,
      carbs_g: 35.3,
      fat_g: 1.23,
      fibre_g: 24.7,
      sugar_g: 0,
      sodium_mg: 6,
      saturated_fat_g: 0.32,
    },
  },
  // Blue Dragon Pad Thai Rice Noodles 200 g (rice flour 90%, water), dry, label
  // per 100 g (tesco.com product 317312083, read 16 Nov 2026). Salt 0.05 g =
  // 20 mg sodium. For names that only come dry (lookup.ts); "dried rice
  // noodles" found "rice", the grain. Bare "rice noodles" stays the cooked row.
  {
    name: "dried rice noodles",
    per_100g: {
      calories: 363,
      protein_g: 7.1,
      carbs_g: 81,
      fat_g: 0.9,
      fibre_g: 1.1,
      sugar_g: 0,
      sodium_mg: 20,
      saturated_fat_g: 0.4,
    },
  },
  // Biona Organic Seitan Pieces 350 g jar (water, wheat gluten, wheat flour,
  // tamari), label per 100 g (ocado.com product 269975011, read 16 Nov 2026).
  // Salt 0.5 g = 200 mg sodium. CoFID has no seitan.
  {
    name: "seitan",
    per_100g: {
      calories: 101,
      protein_g: 17,
      carbs_g: 7.2,
      fat_g: 0.5,
      fibre_g: 0.7,
      sugar_g: 0.1,
      sodium_mg: 200,
      saturated_fat_g: 0.1,
    },
  },
  // Tesco Plant Chef Meat Free Mince 454 g, frozen, 95% rehydrated textured soya
  // protein (tesco.com product 307743774, read 16 Nov 2026). The label is per
  // 100 g cooked: 126 kcal, protein 17.1 g, carbohydrate 9.9 g, fat 1.7 g
  // (saturates 0.3 g), fibre 1.4 g, sugars 2.2 g, salt 0.49 g. It says 454 g
  // cooks to 420 g, so per 100 g as sold is the cooked figure × 420/454 (0.925),
  // which is what a recipe's weight from the pack needs. CoFID has no meat-free
  // mince ("Quorn, pieces" is mycoprotein, not soya).
  {
    name: "meat free mince",
    per_100g: {
      calories: 117,
      protein_g: 15.8,
      carbs_g: 9.2,
      fat_g: 1.6,
      fibre_g: 1.3,
      sugar_g: 2,
      sodium_mg: 181,
      saturated_fat_g: 0.3,
    },
  },
];

/** Foods CoFID has no row for come first: each names its source (world-foods.ts). */
const WORLD_FOOD_ENTRIES: NutritionLookupEntry[] = WORLD_FOODS.map(({ name, per_100g, typical_piece_g }) => ({
  name,
  per_100g,
  ...(typical_piece_g != null ? { typical_piece_g } : {}),
}));

export const NUTRITION_DB = [
  NUTRITION_DB_CORE,
  NUTRITION_DB_UK_EXPANSION,
  NUTRITION_DB_UK_EXPANSION_PART2,
].reduce(mergeNutritionEntriesUnique, WORLD_FOOD_ENTRIES);
