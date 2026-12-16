import { toUkFoodWords } from "@/lib/nutrition/everydayNames";

/**
 * Typical retail / portion weights for whole foods (UK-oriented).
 * Shared by grocery display (piece count) and nutrition gram conversion.
 */
export type PieceWeightEntry = { label: string; grams: number };

export const PIECE_WEIGHT_MAP: Record<string, PieceWeightEntry> = {
  apple: { label: "apple", grams: 182 },
  banana: { label: "banana", grams: 118 },
  egg: { label: "egg", grams: 58 },
  eggs: { label: "egg", grams: 58 },
  orange: { label: "orange", grams: 131 },
  lemon: { label: "lemon", grams: 84 },
  lime: { label: "lime", grams: 67 },
  avocado: { label: "avocado", grams: 200 },
  "bell pepper": { label: "bell pepper", grams: 160 },
  pepper: { label: "pepper", grams: 160 },
  "red pepper": { label: "red pepper", grams: 160 },
  "yellow pepper": { label: "yellow pepper", grams: 160 },
  "green pepper": { label: "green pepper", grams: 160 },
  tomato: { label: "tomato", grams: 123 },
  // USDA SR Legacy, "1 cherry". Ten of them counted as ten whole
  // tomatoes, 1.2 kg.
  "cherry tomato": { label: "cherry tomato", grams: 17 },
  onion: { label: "onion", grams: 150 },
  "red onion": { label: "red onion", grams: 150 },
  // USDA SR Legacy, "1 medium (4-1/8 in long)". It took a whole onion's 150 g.
  "spring onion": { label: "spring onion", grams: 15 },
  shallot: { label: "shallot", grams: 30 },
  potato: { label: "potato", grams: 213 },
  "sweet potato": { label: "sweet potato", grams: 200 },
  carrot: { label: "carrot", grams: 80 },
  courgette: { label: "courgette", grams: 200 },
  // Tesco "Aubergine Each 250G" (261089443). "Eggplant" counted as an egg, 58 g.
  aubergine: { label: "aubergine", grams: 250 },
  cucumber: { label: "cucumber", grams: 300 },
  "garlic clove": { label: "garlic clove", grams: 5 },
  garlic: { label: "garlic bulb", grams: 40 },
  mushroom: { label: "mushroom", grams: 20 },
  mushrooms: { label: "mushroom", grams: 20 },
  broccoli: { label: "broccoli head", grams: 400 },
  cauliflower: { label: "cauliflower", grams: 600 },
  corn: { label: "corn cob", grams: 150 },
  "corn on the cob": { label: "corn cob", grams: 150 },
  mango: { label: "mango", grams: 300 },
  peach: { label: "peach", grams: 150 },
  pear: { label: "pear", grams: 178 },
  // USDA SR Legacy: "1 fruit" of clementine, "1 medium" tangerine (mandarin).
  clementine: { label: "clementine", grams: 74 },
  satsuma: { label: "satsuma", grams: 74 },
  "easy peeler": { label: "easy peeler", grams: 74 },
  tangerine: { label: "tangerine", grams: 88 },
  mandarin: { label: "mandarin", grams: 88 },
  // USDA SR Legacy, "1 fruit", the edible part. It counted as an apple.
  pineapple: { label: "pineapple", grams: 905 },
  plum: { label: "plum", grams: 78 },
  kiwi: { label: "kiwi", grams: 76 },
};

const PATTERNS = Object.keys(PIECE_WEIGHT_MAP)
  .sort((a, b) => b.length - a.length)
  .map((key) => ({ key, pattern: new RegExp(`\\b${key}(?:s|es)?\\b`) }));

/**
 * Longest whole-word match on the ingredient name, singular or plural. Part of
 * a word used to count, so "pineapple" was an apple and "peppercorn" a pepper.
 */
export function matchPieceWeight(normalisedName: string): PieceWeightEntry | null {
  const n = toUkFoodWords(normalisedName);
  if (!n) return null;
  if (PIECE_WEIGHT_MAP[n]) return PIECE_WEIGHT_MAP[n];
  const key = PATTERNS.find(({ pattern }) => pattern.test(n))?.key;
  return key ? PIECE_WEIGHT_MAP[key]! : null;
}
