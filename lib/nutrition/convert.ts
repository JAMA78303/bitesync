import type { NutritionLookupEntry } from "@/types";
import { ALLOWED_UNITS } from "@/types";
import { toUkFoodWords } from "@/lib/nutrition/everydayNames";
import { lookupNutrition } from "@/lib/nutrition/lookup";
import { matchPieceWeight } from "@/lib/nutrition/pieceWeights";

/** Average grams per countable whole-food unit (UK-style portions). Keys are lowercase. */
export const PIECE_WEIGHTS_G: Record<string, number> = {
  banana: 120,
  apple: 150,
  orange: 130,
  pear: 170,
  peach: 150,
  kiwi: 76,
  mango: 200,
  avocado: 150,
  lemon: 58,
  lime: 44,
  fig: 50,
  plum: 78,
  apricot: 35,

  onion: 150,
  "small onion": 110,
  "red onion": 150,
  mushroom: 20,
  mushrooms: 20,
  "garlic clove": 5,
  garlic: 5,
  egg: 60,
  eggs: 60,
  pepper: 160,
  "red pepper": 160,
  "green pepper": 160,
  "yellow pepper": 160,
  courgette: 196,
  cucumber: 300,
  tomato: 123,
  carrot: 100,
  potato: 175,
  "sweet potato": 180,
  beetroot: 100,
  leek: 150,

  "bread slice": 40,
  "tortilla wrap": 64,
  tortilla: 40,
  tortillas: 40,
  wrap: 64,
  wraps: 64,
  "chicken breast": 175,
  "chicken breasts": 175,
  chilli: 15,
  "red chilli": 15,
  "pitta bread": 60,
  pitta: 60,
  bagel: 98,

  rasher: 25,
  "bacon rasher": 25,
  sausage: 55,
  "egg white": 30,
  "egg yolk": 18,

  "stock cube": 10,

  walnut: 5,
  almond: 1,

  sheet: 20,
};

const STANDARD_UNIT_TO_GRAMS_PER_UNIT: Record<string, number> = {
  g: 1,
  kg: 1000,
  oz: 28.35,
  lb: 453.59,
  mg: 0.001,
  ml: 1,
  l: 1000,
  cl: 10,
  tsp: 5,
  tbsp: 15,
  cup: 240,
  "fl oz": 29.57,
  fl_oz: 29.57,
};

/** Count-style units with a fixed grams multiplier (not per-ingredient table). */
const COUNT_STYLE_MULTIPLIERS: Record<string, number> = {
  // 1/16 of a level teaspoon, which holds 6 g of salt. It had no weight, so
  // "1 pinch salt" counted as a food we couldn't match.
  pinch: 0.4,
  pinches: 0.4,
  dash: 0.4,
  dashes: 0.4,
  handful: 40,
  handfuls: 40,
  sprig: 5,
  sprigs: 5,
  stalk: 30,
  stalks: 30,
  head: 500,
  heads: 500,
  bunch: 100,
  bunches: 100,
  can: 400,
  cans: 400,
  tin: 400,
  tins: 400,
  jar: 350,
  jars: 350,
  sachet: 10,
  sachets: 10,
  fillet: 150,
  fillets: 150,
  breast: 175,
  breasts: 175,
  thigh: 120,
  thighs: 120,
  drumstick: 100,
  drumsticks: 100,
  tortilla: 40,
  tortillas: 40,
};

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whole-word / phrase match so short keys (e.g. egg) do not match eggplant. */
function phraseBoundaryRegex(key: string): RegExp {
  const parts = key
    .trim()
    .split(/\s+/)
    .map(escapeRegExp)
    .join("\\s+");
  return new RegExp(`(^|[^a-z0-9])${parts}([^a-z0-9]|$)`, "i");
}

export function lookupPieceWeightGramsPerUnit(rawName: string): number | null {
  const name = toUkFoodWords(rawName);
  if (!name) return null;

  const fromShared = matchPieceWeight(name);
  if (fromShared != null) return fromShared.grams;

  const direct = PIECE_WEIGHTS_G[name];
  if (direct != null) return direct;

  if (name.endsWith("ies")) {
    const y = `${name.slice(0, -3)}y`;
    if (PIECE_WEIGHTS_G[y] != null) return PIECE_WEIGHTS_G[y];
  }
  if (name.endsWith("es") && name.length > 4) {
    const stem = name.slice(0, -2);
    if (PIECE_WEIGHTS_G[stem] != null) return PIECE_WEIGHTS_G[stem];
  }
  if (name.endsWith("s") && name.length > 3) {
    const singular = name.slice(0, -1);
    if (PIECE_WEIGHTS_G[singular] != null) return PIECE_WEIGHTS_G[singular];
  }

  const keys = Object.keys(PIECE_WEIGHTS_G).sort((a, b) => b.length - a.length);
  // A plural last word hid the key from the whole-word match: "green chillies"
  // and "bird's eye chillies" never matched "chilli", so they had no grams and
  // fell to the AI estimate.
  const forms = [name];
  if (name.endsWith("es") && name.length > 4) forms.push(name.slice(0, -2));
  if (name.endsWith("s") && name.length > 3) forms.push(name.slice(0, -1));
  for (const form of forms) {
    for (const key of keys) {
      if (phraseBoundaryRegex(key).test(form)) {
        return PIECE_WEIGHTS_G[key]!;
      }
    }
  }
  return null;
}

/**
 * A size used as the unit ("2 medium" eggs, "1 large" onion): one whole piece,
 * scaled from the table's typical (medium) weight. Ratios follow UK egg sizes —
 * small under 53 g, medium 53–63 g, large 63–73 g, very large over 73 g — around
 * the 58 g medium egg in the piece table.
 */
const SIZE_UNIT_FACTORS: Record<string, number> = {
  small: 0.85,
  medium: 1,
  large: 1.15,
  "extra large": 1.3,
  "very large": 1.3,
};

export function isPieceLikeUnit(unit: string): boolean {
  const u = unit.toLowerCase().trim();
  return ["piece", "pieces", "whole", "unit", "units", "each", "item", "items", ""].includes(u);
}

function breadLikeName(name: string): boolean {
  return /\b(bread|toast|sourdough|bagel|pitta|pita|brioche|ciabatta)\b/i.test(name);
}

export function shouldShowApproxWeightHint(unit: string): boolean {
  const u = unit.toLowerCase().trim();
  return (
    isPieceLikeUnit(u) ||
    u === "slice" ||
    u === "slices" ||
    u === "rasher" ||
    u === "rashers" ||
    u === "clove" ||
    u === "cloves"
  );
}

/** Units that measure volume. Mass units (g, kg, oz, lb, mg) never use cup weights. */
const VOLUME_UNITS = new Set(["ml", "l", "cl", "tsp", "tbsp", "cup", "fl oz", "fl_oz"]);

/**
 * Grams in one cup for foods far from water's density, from King Arthur
 * Baking's ingredient weight chart (kingarthurbaking.com/learn/ingredient-weight-chart),
 * scaled to one cup where the chart gives ½ or ¼ cup. Every volume unit uses
 * them in proportion (a tablespoon is 1/16 cup, a teaspoon 1/48): before,
 * every cup was 240 g, so "1 cup dry oats" was costed at 240 g instead of 89 g
 * and "1 tbsp cocoa" at 15 g instead of about 5. Foods not listed, and all
 * liquids, keep water's 240 g per cup. Most specific first; matched on the
 * name before any comma or bracket.
 */
const CUP_WEIGHTS_G: [RegExp, number][] = [
  // Flours and starches.
  [/^(?:almond flour|ground almonds?)$/, 96],
  [/^coconut flour$/, 128],
  [/^oat flour$/, 92],
  [/^(?:white )?rice flour$/, 142],
  [/^(?:cornflour|cornstarch|corn starch)$/, 112],
  [/^(?:self[- ]raising|self[- ]rising)(?: white)? flour$/, 113],
  [/^(?:wholemeal|whole ?wheat|wholewheat)(?: bread)? flour$/, 113],
  [/^(?:(?:plain|all[- ]purpose|strong|bread|white)\s+)*flour$/, 120],
  [/^(?:unsweetened |raw )?cocoa(?: powder)?$/, 84],
  // Sugars and syrups.
  [/^(?:light |dark )?(?:soft )?brown sugar$/, 213],
  [/^(?:icing|confectioners'?|powdered) sugar$/, 113],
  // The chart's "superfine sugar, castor sugar".
  [/^(?:golden |white )?(?:caster|castor|superfine) sugar$/, 190],
  [/^demerara(?: sugar)?$/, 220],
  [/^(?:granulated |white |granulated white )?sugar$/, 198],
  [/^(?:runny |clear )?honey$/, 336],
  [/^(?:pure )?maple syrup$/, 312],
  [/^(?:light |dark )?corn syrup$/, 312],
  // Not on the chart: Lyle's Golden Syrup label, 21 g a tablespoon (USDA FDC 2027743).
  [/^golden syrup$/, 336],
  [/^molasses$/, 340],
  [/^(?:smooth |crunchy |creamy )?peanut butter$/, 270],
  // Grains, dry.
  [/^steel[- ]cut oats$/, 140],
  [/^(?:(?:rolled|porridge|old[- ]fashioned|quick|quick[- ]cooking|jumbo|dry)\s+)*oats$/, 89],
  // The chart's long grain dry rice; used for the other dry white rices too.
  [/^(?:(?:uncooked|dry|white|long[- ]grain|basmati|jasmine)\s+)*rice$/, 198],
  [/^cooked brown rice$/, 170],
  [/^(?:(?:uncooked|dry|white|red|black|tri[- ]colou?r)\s+)*quinoa$/, 177],
  [/^(?:uncooked |dry )?bulgu?r(?: wheat)?$/, 152],
  [/^(?:uncooked |dry )?pearl barley$/, 213],
  [/^(?:uncooked |dry )?millet(?: grain)?$/, 206],
  [/^(?:(?:dry|instant|quick[- ]cook)\s+)?polenta$/, 163],
  [/^(?:yellow |fine )?cornmeal$/, 156],
  [/^semolina(?: flour)?$/, 163],
  // Not on the chart: USDA SR Legacy portions. Couscous, dry 169699; lentils,
  // raw 172420 (192 g) and boiled 172421 (198 g). A bare "lentils" is costed
  // as the drained tin, so it takes the cooked figure.
  [/^(?:(?:uncooked|dry|wholewheat|whole wheat)\s+)*couscous$/, 173],
  [/^(?:(?:dried|dry|uncooked)\s+)+(?:(?:red|green|brown|puy|black|beluga|yellow|split)\s+)*lentils$/, 192],
  [/^(?:(?:cooked|tinned|canned|drained|red|green|brown|puy|black|beluga|yellow|split)\s+)*lentils$/, 198],
  // Nuts, seeds and dried fruit.
  [/^(?:sliced|flaked) almonds?$/, 86],
  [/^(?:whole )?almonds?$/, 142],
  [/^(?:chopped )?walnuts?$/, 113],
  [/^(?:chopped |diced )?pecans?$/, 114],
  [/^(?:roasted |unsalted )?peanuts$/, 142],
  [/^cashews?(?: nuts?)?$/, 113],
  [/^pumpkin seeds$/, 160],
  [/^sunflower seeds$/, 140],
  [/^chia seeds$/, 148],
  [/^(?:flax meal|flaxseed meal|ground flaxseeds?|ground linseeds?|milled flaxseeds?|milled linseeds?)$/, 100],
  [/^sesame seeds$/, 142],
  [/^(?:desiccated|shredded)(?: unsweetened| sweetened)? coconut$/, 85],
  [/^(?:dark |milk |white |semi[- ]sweet )?chocolate chips$/, 170],
  [/^raisins$/, 149],
  [/^dried cranberries$/, 114],
  // Breadcrumbs and cheese.
  [/^panko(?: breadcrumbs)?$/, 50],
  [/^(?:dried|dry) breadcrumbs$/, 112],
  [/^fresh breadcrumbs$/, 84],
  [/^(?:grated )?parmesan(?: cheese)?$/, 100],
  [/^(?:grated |shredded )?(?:cheddar|mozzarella|swiss|monterey jack)(?: cheese)?$/, 113],
  // Dairy close to water, listed so a cup is the chart's figure.
  [/^(?:(?:unsalted|salted|softened|melted)\s+)?butter$/, 226],
  [/^cottage cheese$/, 226],
];

/** Grams in one cup of this food, or null to use water's density. */
export function gramsPerCup(rawName: string): number | null {
  const name = toUkFoodWords(rawName.split(/[,(]/)[0]!);
  if (!name) return null;
  return CUP_WEIGHTS_G.find(([pattern]) => pattern.test(name))?.[1] ?? null;
}

function resolveGrams(
  quantity: number,
  unit: string,
  nutritionEntry: NutritionLookupEntry | null,
  ingredientName: string | undefined,
): number | null {
  if (!Number.isFinite(quantity) || quantity <= 0) return null;

  const u = unit.toLowerCase().trim();
  const name = ingredientName?.trim() ?? "";

  if (u === "slice" || u === "slices") {
    const per =
      nutritionEntry?.typical_slice_g != null && nutritionEntry.typical_slice_g > 0
        ? nutritionEntry.typical_slice_g
        : name && breadLikeName(name)
          ? 40
          : 30;
    return quantity * per;
  }

  if (u === "rasher" || u === "rashers") {
    return quantity * 25;
  }

  if (u === "clove" || u === "cloves") {
    return quantity * 5;
  }

  const sizeFactor = SIZE_UNIT_FACTORS[u.replace(/\s+/g, " ")];
  if (isPieceLikeUnit(u) || sizeFactor != null) {
    const factor = sizeFactor ?? 1;
    if (name) {
      const tableG = lookupPieceWeightGramsPerUnit(name);
      if (tableG != null) return quantity * tableG * factor;
    }
    const typical = nutritionEntry?.typical_piece_g;
    if (typical != null && typical > 0) {
      return quantity * typical * factor;
    }
    return null;
  }

  if (!u && name) {
    const tableG = lookupPieceWeightGramsPerUnit(name);
    if (tableG != null) return quantity * tableG;
  }

  const countMul = COUNT_STYLE_MULTIPLIERS[u];
  if (countMul != null) {
    return quantity * countMul;
  }

  const std = STANDARD_UNIT_TO_GRAMS_PER_UNIT[u];
  if (std != null) {
    if (VOLUME_UNITS.has(u)) {
      const perCup = gramsPerCup(name);
      if (perCup != null) return quantity * std * (perCup / STANDARD_UNIT_TO_GRAMS_PER_UNIT.cup!);
    }
    if (/\boil\b/i.test(name) && (u === "tbsp" || u === "tsp")) {
      return quantity * (u === "tbsp" ? 13.5 : 4.5);
    }
    if (/\b(purée|puree|paste)\b/i.test(name) && u === "tbsp") {
      return quantity * 16;
    }
    if (/\b(spice|spices|ground)\b/i.test(name) && u === "tsp") {
      return quantity * 2;
    }
    return quantity * std;
  }

  return null;
}

/** Mass/volume + count helpers; optional ingredient name unlocks whole-food weights. */
export function toGrams(quantity: number, unit: string, ingredientName?: string): number | null {
  return resolveGrams(quantity, unit, null, ingredientName);
}

/** Converts quantity + unit to grams using nutrition DB overrides when present, then piece-weight table. */
export function ingredientGrams(
  quantity: number,
  unit: string,
  nutritionEntry: NutritionLookupEntry | null,
  ingredientName?: string,
): number | null {
  return resolveGrams(quantity, unit, nutritionEntry, ingredientName);
}

export function getSupportedUnits(): string[] {
  const extra = [...Object.keys(STANDARD_UNIT_TO_GRAMS_PER_UNIT), ...Object.keys(COUNT_STYLE_MULTIPLIERS)];
  return [...new Set([...(ALLOWED_UNITS as readonly string[]), ...extra])].sort((a, b) =>
    a.localeCompare(b),
  );
}

const LIQUID_PATTERN =
  /\b(oil|olive oil|milk|water|stock|broth|cream|juice|vinegar|wine|sauce|paste|pur[ée]e|honey|syrup|yoghurt|yogurt|buttermilk|coconut milk)\b/i;
const SPICE_PATTERN =
  /\b(spice|spices|pepper|salt|paprika|cumin|oregano|basil|thyme|herb|herbs|ground|chilli|chili|turmeric|coriander|nutmeg|ginger powder)\b/i;
const COUNTABLE_PATTERN =
  /\b(apple|banana|orange|egg|eggs|onion|garlic|mushroom|tomato|potato|pepper|avocado|lemon|lime|carrot|courgette|aubergine|pear|peach|kiwi|bread|wrap|pitta|bagel|rasher|bacon|sausage|fillet|breast|thigh)\b/i;

/** Context-aware unit list for recipe-maker ingredient rows (always includes g). */
export function getUnitsForIngredient(ingredientName: string): string[] {
  const all = getSupportedUnits();
  const name = ingredientName.trim();
  if (!name) return all;

  const preferred: string[] = ["g"];
  const add = (...units: string[]) => {
    for (const unit of units) {
      if (!preferred.includes(unit) && all.includes(unit)) preferred.push(unit);
    }
  };

  if (LIQUID_PATTERN.test(name)) {
    add("ml", "l", "tbsp", "tsp", "cup", "fl oz", "cl");
  } else if (SPICE_PATTERN.test(name)) {
    add("tsp", "tbsp", "pinch", "g");
  } else if (/\b(garlic|onion|shallot)\b/i.test(name)) {
    add("clove", "cloves", "piece", "whole", "kg");
  } else if (/\b(bread|toast|bacon|rashers?)\b/i.test(name)) {
    add("slice", "slices", "rasher", "rashers", "piece");
  } else if (lookupPieceWeightGramsPerUnit(name) != null || COUNTABLE_PATTERN.test(name)) {
    add("piece", "whole", "each", "item", "slice", "handful", "kg");
  } else if (/\b(chicken|beef|pork|lamb|fish|salmon|cod|tuna|prawn|prawns|mince)\b/i.test(name)) {
    add("kg", "oz", "lb", "fillet", "breast", "thigh", "piece");
  } else {
    add("kg", "tbsp", "tsp", "cup", "ml", "oz", "piece");
  }

  for (const unit of all) {
    if (!preferred.includes(unit)) preferred.push(unit);
  }

  return preferred;
}

export function defaultUnitForIngredient(ingredientName: string): string {
  const units = getUnitsForIngredient(ingredientName);
  if (lookupPieceWeightGramsPerUnit(ingredientName.trim()) != null && units.includes("piece")) {
    return "piece";
  }
  if (LIQUID_PATTERN.test(ingredientName) && units.includes("ml")) return "ml";
  return units[0] ?? "g";
}

/** Approximate total grams suffix for ingredient lists, e.g. `(~240g)`. */
export function formatIngredientWeightSuffix(
  quantity: number,
  unit: string,
  ingredientName: string,
): string | null {
  if (!shouldShowApproxWeightHint(unit)) return null;
  const grams = ingredientGrams(quantity, unit, lookupNutrition(ingredientName), ingredientName);
  if (grams == null || grams < 1) return null;
  if (grams >= 1000) return `(~${(grams / 1000).toFixed(1)}kg)`;
  return `(~${Math.round(grams)}g)`;
}

/** Grocery line secondary label: piece-like quantities show count · approximate grams. */
export function formatGroceryQuantitySubtitle(
  quantity: number,
  unit: string,
  name: string,
  formatQty: (q: number) => string,
): string {
  const u = unit.toLowerCase().trim();
  const pieceStyle =
    isPieceLikeUnit(u) ||
    u === "slice" ||
    u === "slices" ||
    u === "rasher" ||
    u === "rashers" ||
    u === "clove" ||
    u === "cloves";

  if (!pieceStyle) {
    return `${formatQty(quantity)} ${unit}`;
  }

  const grams = ingredientGrams(quantity, unit, lookupNutrition(name), name);
  if (grams == null) {
    return unit.trim() ? `${formatQty(quantity)} ${unit}` : `${formatQty(quantity)}`;
  }

  const weightStr = grams >= 1000 ? `${(grams / 1000).toFixed(1)}kg` : `${Math.round(grams)}g`;
  return `${formatQty(quantity)} · ~${weightStr}`;
}
