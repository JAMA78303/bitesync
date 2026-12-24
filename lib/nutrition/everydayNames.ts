/**
 * Everyday and American food names, in the words CoFID and BiteSync's own
 * tables use.
 *
 * CoFID is a UK government database with formal names ("Aubergine, raw",
 * "Beans, haricot, canned, …"), so many ordinary names found another food or
 * nothing at all: "eggplant" was costed as egg (143 kcal per 100 g against
 * 15), "all-purpose flour" as cornflour, "coconut milk" as coconut water, and
 * "cilantro", "arugula" and "navy beans" counted as 0. The 15 Dec 2026 audit
 * of 281 names found 43 with no match.
 *
 * Two steps, both exact rather than scored:
 *   1. toUkFoodWords swaps the word ("eggplant" → "aubergine"), wherever it
 *      appears in the name. Every table sees the swapped name.
 *   2. everydayCofidCode gives the CoFID row for a whole name whose best-scored
 *      row was wrong. everydayNames.test.ts checks each code against the
 *      CoFID import, so a typo can't point at another food.
 *
 * Overrides in the `cofid_overrides` table still come first. Foods CoFID has
 * no row for are in world-foods.ts.
 */

/** "Jalapeño" → "Jalapeno", "crème fraîche" → "creme fraiche", "purée" → "puree". */
export function foldAccents(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/**
 * The same food under its UK name. Word for word, so "grilled eggplant slices"
 * becomes "grilled aubergine slices". Order matters: longer phrases first.
 */
const UK_WORDS: readonly [RegExp, string][] = [
  [/\s*&\s*/g, " and "],
  // Chillies: one spelling. "green chilies" and "chili powder" found nothing.
  [/\bchil(?:i|e)s\b|\bchil(?:i|e)es\b/g, "chillies"],
  [/\bchil(?:i|e)\b/g, "chilli"],
  // Vegetables and herbs.
  [/\beggplants\b/g, "aubergines"],
  [/\beggplant\b/g, "aubergine"],
  [/\bzucchinis?\b/g, "courgette"],
  [/\barugula\b/g, "rocket"],
  [/\brutabagas?\b/g, "swede"],
  [/\b(?:scallions|green onions|salad onions)\b/g, "spring onions"],
  [/\b(?:scallion|green onion|salad onion)\b/g, "spring onion"],
  [/\b(?:bok|pak|pac|buk)[ -]?cho[yi]\b/g, "pak choi"],
  [/\b(?:snow peas|mange ?touts?)\b/g, "mange tout"],
  [/\bstring beans\b/g, "green beans"],
  [/\bsweet corn\b/g, "sweetcorn"],
  [/\bsweet (?=(?:peas|cherry|cherries)\b)/g, ""],
  [/\bharicots? verts?\b/g, "green beans"],
  [/\bbeets\b/g, "beetroot"],
  [/\b(?:napa cabbage|chinese leaf|chinese leaves|wombok)\b/g, "chinese cabbage"],
  // "Coriander" alone is the fresh herb (see rewriteWholeQuery in cofidMatch).
  [/\b(?:dried|dry)\s+cilantro\b/g, "dried coriander leaf"],
  [/\b(?:fresh\s+)?cilantro\b/g, "fresh coriander"],
  // An apple's variety doesn't change its figures. "pink lady apple" and
  // "granny smith apple" took dried apple, 238 kcal per 100 g.
  [/\b(?:pink lady|granny smith|gala|royal gala|braeburn|golden delicious|red delicious|fuji|jazz|honeycrisp|cox|coxs)\s+(?=apples?\b)/g, ""],
  // Pulses.
  [/\b(?:adzuki|azuki)\b/g, "aduki"],
  [/\bsoybeans?\b/g, "soya beans"],
  [/\bgarbanzo(?:s|\s+beans?)?\b/g, "chickpeas"],
  [/\bfava\s+beans?\b/g, "broad beans"],
  [/\blima\s+beans?\b/g, "butter beans"],
  // Breast is sold without skin or bone. "boneless skinless chicken breasts" took average chicken.
  [/\b(?:(?:boneless|skinless|boned|skinned)(?:,| and| &)?\s+)+(?=chicken breast|turkey breast)/g, ""],
  [/\b(?:boneless|bone[- ]in)(?:,| and| &)?\s+(?=(?:skinless |skin[- ]on )?(?:chicken|turkey|pork|beef|lamb))/g, ""],
  // Meat. "85/15" and "93% lean" say how lean the mince is; CoFID has one raw row a meat.
  [/\b\d{2}\s*\/\s*\d{1,2}\s+(?=(?:lean\s+)?(?:ground|beef|turkey|pork))/g, ""],
  [/\bground\s+(beef|turkey|pork|lamb|chicken|veal|venison|bison|meat)\b/g, "$1 mince"],
  [/\b(?:hamburger|burger)\s+meat\b/g, "beef mince"],
  [/\bmeat\s+mince\b/g, "beef mince"],
  [/\bfilet\s+mignon\b/g, "beef fillet steak"],
  [/\b(?:new york|ny)\s+strip(?:\s+steak)?\b|\bstrip\s+steak\b/g, "sirloin steak"],
  [/\brib[- ]?eye\b(?:\s+steaks?)?/g, "ribeye steak"],
  [/\bpork\s+tenderloins?\b/g, "pork fillet"],
  [/(?<!\b(?:dried|dry|brown|potted) )\bshrimps\b/g, "prawns"],
  [/(?<!\b(?:dried|dry|brown|potted) )\bshrimp\b(?! (?:paste|sauce|chips?|crackers?|powder|stock|cocktail|crisps?)\b)/g, "prawns"],
  // Stock.
  [/\b(chicken|beef|vegetable|veg|veggie|lamb|fish)\s+broth\b/g, "$1 stock"],
  // Flour and sugar.
  [/\b(?:all[- ]purpose|ap)\s+flour\b/g, "plain flour"],
  [/\bself[- ]rising\b/g, "self raising"],
  [/\b(?:confectioner'?s'?|powdered)\s+sugar\b/g, "icing sugar"],
  [/\bsuperfine\s+sugar\b/g, "caster sugar"],
  [/\bgolden\s+raisins\b/g, "sultanas"],
  [/\bphyllo\b/g, "filo"],
  [/^vanilla$/g, "vanilla extract"],
  [/\bpita\b/g, "pitta"],
  // Milk and cream.
  [/\b(?:skim|non[- ]?fat|fat[- ]free)\s+milk\b/g, "skimmed milk"],
  [/\b(?:2\s*%|2 percent|reduced[- ]fat)\s+milk\b/g, "semi skimmed milk"],
  [/\b(?:1\s*%|1 percent|low[- ]fat)\s+milk\b/g, "1% fat milk"],
  [/\bheavy\s+(?:whipping\s+)?cream\b/g, "whipping cream"],
  // Tinned in water. CoFID's tinned fish is the one in brine; pulses and
  // vegetables are the food itself, drained.
  [/\b((?:tuna|sardines?|mackerel|salmon)(?:\s+(?:chunks?|steaks?|fillets?|flakes?))*)\s+in\s+(?:(?:spring|mineral|salted|unsalted)\s+)?water\b/g, "$1 in brine"],
  [/\s+in\s+(?:(?:spring|mineral|salted|unsalted|its own)\s+)?water\b/g, ""],
];

/**
 * One lookup asks for the same name in UK words a dozen times, and sizing a
 * starter library repeats a few dozen foods for hundreds of lookups: that was
 * most of its calculation time. Same name in, same words out, so keep them.
 */
const UK_WORDS_CACHE_MAX = 2000;
const ukWordsCache = new Map<string, string>();

/** The name in lower case, without accents, in UK food words. */
export function toUkFoodWords(name: string): string {
  const cached = ukWordsCache.get(name);
  if (cached !== undefined) return cached;
  let out = foldAccents(name).toLowerCase();
  for (const [from, to] of UK_WORDS) out = out.replace(from, to);
  out = out.replace(/\s+/g, " ").trim();
  if (ukWordsCache.size >= UK_WORDS_CACHE_MAX) ukWordsCache.clear();
  ukWordsCache.set(name, out);
  return out;
}

/** "potatoes" → "potato", "berries" → "berry", "cakes" → "cake". */
export function singularWord(token: string): string {
  const t = token.toLowerCase();
  if (t.endsWith("ies") && t.length > 4) return `${t.slice(0, -3)}y`;
  if (t.endsWith("oes") && t.length > 4) return t.slice(0, -2);
  // -es is a plural ending only after ch, sh, x, z or ss ("peaches", "boxes").
  // Elsewhere the e belongs to the word: "cakes" → "cake", "olives" → "olive"
  // (this used to give "cak" and "oliv", which matched neither singular).
  if (/(?:ch|sh|x|z|ss)es$/.test(t) && t.length > 4) return t.slice(0, -2);
  if (t.endsWith("s") && t.length > 3 && !t.endsWith("ss")) return t.slice(0, -1);
  return t;
}

/** Words that describe a food without saying which it is. */
const DESCRIBING_WORDS =
  /^(?:black|white|red|green|yellow|brown|tinned|canned|fresh|dried|smoked|roasted|roast|grilled|cooked|baked|large|small|sliced|chopped|fillet|chunk|slice|piece|whole|half|low|fat|reduced|hot|cold|sweet|meat|steak|hoop|segment|flake|the|and|of)$/;

function foodWords(name: string): string[] {
  return toUkFoodWords(name)
    .replace(/yoghurt/g, "yogurt")
    .split(/[^a-z]+/)
    .filter((word) => word.length >= 3)
    .map(singularWord)
    .filter((word) => !DESCRIBING_WORDS.test(word));
}

/** "Tuna in olive oil" → "tuna", "Greek yoghurt with honey" → "greek yoghurt". Null for other names. */
export function foodBeforeInOrWith(name: string): string | null {
  return /^(.{3,}?)\s+(?:in|with)\s+\S/.exec(toUkFoodWords(name))?.[1] ?? null;
}

/**
 * The food itself, when `matched` is a row for what it comes in. Tuna in olive
 * oil was costed as olive oil (899 kcal per 100 g) and Greek yoghurt with honey
 * as honey. Null when the matched row is about the food, or the name has no
 * "in" or "with".
 */
export function foodMissedByMatch(name: string, matched: string | null): string | null {
  const food = foodBeforeInOrWith(name);
  if (!food || matched == null) return food;
  const row = new Set(foodWords(matched));
  return foodWords(food).every((word) => row.has(word)) ? null : food;
}

/** Words that don't change which food it is, or its figures per 100 g. */
const NEUTRAL_WORDS =
  /\b(?:fresh|freshly|organic|free[- ]range|ripe|large|medium|small|raw|uncooked|chopped|diced|sliced|cubed|halved|quartered|peeled|trimmed|washed|rinsed|grated|shredded|finely|roughly|coarsely|thinly|thickly|good[- ]quality|plain)\b/g;

/** One spelling per name: UK words, no punctuation, last word singular. */
function nameKey(name: string): string {
  const words = toUkFoodWords(name)
    .replace(/\byoghurt/g, "yogurt")
    .replace(/\bwhole[- ]wheat\b/g, "wholewheat")
    .replace(/\b(low|reduced|full|half|fat|semi|non|long|sun|low) ?-(?=\w)/g, "$1 ")
    .replace(/'/g, "")
    .replace(/[^a-z0-9%]+/g, " ")
    .trim()
    .split(" ");
  words.push(singularWord(words.pop() ?? ""));
  return words.join(" ");
}

function neutralKey(key: string): string {
  const stripped = key.replace(NEUTRAL_WORDS, " ").replace(/\s+/g, " ").trim();
  return stripped || key;
}

export type EverydayRow = {
  /** CoFID food code and the name that code has in CoFID. */
  code: string;
  row: string;
  names: readonly string[];
};

/**
 * Whole names and the CoFID row for that food. Singular and plural, and words
 * like "fresh", "large" or "chopped", are handled by the lookup, so list each
 * name once.
 *
 * The same conventions as the matcher: grains, pasta and flour dry; pulses
 * from a tin unless the name says dried (dals are sold dry); meat and fish raw.
 */
export const EVERYDAY_COFID_ROWS: readonly EverydayRow[] = [
  // --- Vegetables, herbs and fruit ---
  // Several rows score the same for these, so the order they were read in decided.
  { code: "14-375", row: "Raspberries, raw", names: ["raspberry"] },
  { code: "14-382", row: "Cherries, flesh and skin, raw", names: ["cherry"] },
  { code: "14-350", row: "Grapes, average", names: ["grape"] },
  { code: "14-129", row: "Lemons, peeled, flesh only", names: ["lemon"] },
  // "roasted sweet potato" and "mashed sweet potato" took "Sweets, boiled", 327 kcal per 100 g.
  { code: "13-646", row: "Sweet potato, flesh only, boiled in unsalted water", names: ["sweet potato", "baking sweet potato", "sweet baking potato", "boiled sweet potato", "cooked sweet potato", "mashed sweet potato", "sweet potato mash", "sweet potato puree"] },
  { code: "13-672", row: "Sweet potato, baked", names: ["baked sweet potato", "roasted sweet potato", "roast sweet potato", "sweet jacket potato", "jacket sweet potato"] },
  { code: "17-833", row: "Coffee, infusion, average", names: ["coffee", "black coffee", "filter coffee"] },
  { code: "17-165", row: "Tea, black, infusion, average", names: ["tea", "black tea"] },
  { code: "11-947", row: "Bread, seeded", names: ["rye bread"] },
  { code: "13-161", row: "Aubergine, raw", names: ["aubergine"] },
  { code: "13-627", row: "Courgette, raw", names: ["yellow squash", "summer squash"] },
  { code: "13-888", row: "Coriander leaves, fresh", names: ["coriander", "fresh coriander", "coriander leaves", "fresh coriander leaves"] },
  { code: "13-818", row: "Coriander leaves, dried", names: ["dried coriander leaf", "dried coriander leaves"] },
  { code: "13-522", row: "Rocket, raw", names: ["rocket", "rocket leaves", "wild rocket"] },
  { code: "13-352", row: "Spring onions, bulbs and tops, raw", names: ["spring onion"] },
  { code: "13-499", row: "Onions, raw", names: ["red onion", "white onion", "yellow onion", "brown onion", "sweet onion", "sweet white onion", "sweet red onion", "sweet yellow onion", "raw onion"] },
  { code: "13-516", row: "Pak choi, steamed", names: ["pak choi", "baby pak choi"] },
  { code: "13-331", row: "Radish, white/mooli, raw", names: ["daikon", "daikon radish", "mooli", "white radish"] },
  { code: "13-348", row: "Spring greens, raw", names: ["spring greens", "collard greens", "collards"] },
  {
    code: "13-316",
    row: "Peppers, capsicum, chilli, green, raw",
    names: ["jalapeno", "jalapeno pepper", "jalapeno chilli", "serrano", "serrano pepper", "serrano chilli", "green chilli"],
  },
  { code: "13-318", row: "Peppers, capsicum, green, raw", names: ["poblano", "poblano pepper", "poblano chilli"] },
  { code: "13-526", row: "Pepper, capsicum, yellow, raw", names: ["yellow pepper", "orange pepper", "yellow bell pepper", "orange bell pepper"] },
  {
    code: "13-317",
    row: "Peppers, capsicum, chilli, red, raw",
    names: ["scotch bonnet", "scotch bonnet pepper", "scotch bonnet chilli", "habanero", "habanero pepper", "habanero chilli", "fresno chilli", "red jalapeno"],
  },
  // "tomato" took cherry tomatoes (22 kcal against 14).
  { code: "13-517", row: "Tomatoes, standard, raw", names: ["tomato", "vine tomato", "salad tomato", "plum tomato", "roma tomato", "beef tomato", "beefsteak tomato"] },
  {
    code: "13-530",
    row: "Tomatoes, canned, whole contents",
    names: ["chopped tomatoes", "tinned tomatoes", "canned tomatoes", "tinned chopped tomatoes", "canned chopped tomatoes", "diced tomatoes", "canned diced tomatoes", "crushed tomatoes", "canned crushed tomatoes", "tinned plum tomatoes", "canned plum tomatoes"],
  },
  // Hass is the avocado shops sell; "avocado" took the watery Fuerte.
  { code: "14-386", row: "Avocado, Hass, flesh only", names: ["avocado", "hass avocado", "avocado flesh"] },
  // Plurals took "Sweet potato and onion layer" and "Potatoes, duchesse".
  // "baking potato" took "Sweet potato, baked". It is weighed raw, so it goes
  // with the other raw potatoes; a baked or jacket potato is weighed cooked (13-491).
  { code: "13-490", row: "Potatoes, old, boiled in unsalted water, flesh only", names: ["potato", "white potato", "maris piper", "maris piper potato", "king edward potato", "russet potato", "yukon gold potato", "red potato", "floury potato", "boiled potato", "baking potato", "idaho potato", "desiree potato", "rooster potato"] },
  { code: "13-495", row: "Potatoes, new and salad, boiled in unsalted water, flesh and skin", names: ["new potato", "baby potato", "salad potato", "charlotte potato", "baby new potato", "fingerling potato", "jersey royal", "jersey royal potato", "waxy potato", "anya potato", "nicola potato"] },
  { code: "13-486", row: "Potato chips, fine cut, from fast food outlets", names: ["french fries", "fries"] },
  { code: "13-598", row: "Potato powder, instant, raw", names: ["instant mash", "instant mashed potato", "instant mash powder", "mashed potato flakes", "potato flakes"] },
  { code: "13-505", row: "Mushrooms, white, raw", names: ["portobello mushroom", "portobello", "portobellini mushroom", "cremini mushroom", "cremini", "chestnut mushroom", "button mushroom", "white mushroom", "flat mushroom", "field mushroom"] },
  // The nearest dried mushroom CoFID has; a recipe uses 10–20 g.
  { code: "13-294", row: "Mushrooms, shiitake, dried, raw", names: ["dried porcini", "dried porcini mushroom", "porcini", "dried mushroom", "dried wild mushroom", "dried shiitake mushroom", "dried shiitake"] },
  { code: "13-520", row: "Lettuce, average, raw", names: ["mixed greens", "mixed leaves", "mixed salad leaves", "salad leaves", "mixed salad", "spring mix", "lettuce leaves", "salad greens", "romaine", "little gem", "cos lettuce", "gem lettuce", "butterhead lettuce"] },
  { code: "13-187", row: "Cabbage, Chinese, raw", names: ["chinese cabbage"] },
  { code: "13-531", row: "Tomato puree", names: ["tomato puree", "tomato paste", "tomato concentrate", "double concentrate tomato puree"] },
  { code: "14-319", row: "Apples, eating, raw, flesh and skin", names: ["apple", "eating apple", "red apple", "green apple"] },
  { code: "14-320", row: "Apples, cooking, stewed without sugar, flesh only", names: ["applesauce", "unsweetened applesauce", "apple puree", "stewed apple"] },
  { code: "14-339", row: "Melon, Canteloupe-type, flesh only", names: ["cantaloupe", "cantaloupe melon", "rockmelon"] },
  { code: "14-354", row: "Melon, flesh only, average", names: ["melon", "honeydew", "honeydew melon"] },
  { code: "14-259", row: "Sharon fruit, flesh only", names: ["persimmon", "sharon fruit", "kaki"] },
  // "pitted dates" took fresh yellow dates (124 kcal). Packets, and medjool, are the dried fruit.
  { code: "14-394", row: "Dates, dried, flesh and skin", names: ["date", "pitted date", "dried date", "dried pitted date", "medjool date", "pitted medjool date", "deglet nour date"] },
  { code: "14-372", row: "Plums, dessert, flesh and skin, raw", names: ["plum", "red plum", "victoria plum"] },

  // --- Pulses ---
  {
    code: "13-665",
    row: "Beans, haricot, canned, re-heated, drained",
    names: ["navy beans", "great northern beans", "haricot beans", "white beans", "canned white beans", "tinned white beans", "canned navy beans", "tinned haricot beans"],
  },
  { code: "13-086", row: "Beans, haricot, whole, dried, raw", names: ["dried navy beans", "dried haricot beans", "dried great northern beans", "dried white beans"] },
  { code: "13-661", row: "Lentils, green and brown, whole, dried, boiled in unsalted water", names: ["puy lentils", "cooked puy lentils", "beluga lentils", "black lentils", "french lentils"] },
  // Dals are sold dry, split and skinned.
  { code: "13-104", row: "Beans, pigeon peas, dahl, dried, raw", names: ["toor dal", "tur dal", "toor daal", "arhar dal", "toovar dal", "toor dhal"] },
  { code: "13-098", row: "Beans, mung, dahl, dried, raw", names: ["moong dal", "mung dal", "moong daal", "mung dhal", "moong dhal", "split mung beans"] },
  { code: "13-060", row: "Black gram, duhli urad dahl, split, dried, raw", names: ["urad dal", "urad daal", "urad dhal", "split urad dal", "white urad dal"] },
  { code: "13-056", row: "Black gram, urad gram, whole, dried, raw", names: ["whole urad dal", "black urad dal", "black gram", "sabut urad"] },
  { code: "13-076", row: "Beans, chick peas, Kabuli, split, dried, raw", names: ["chana dal", "channa dal", "chana daal", "chana dhal", "split chickpeas", "bengal gram"] },
  { code: "13-657", row: "Lentils, red, split, dried, raw", names: ["masoor dal", "masoor daal", "masoor dhal", "dried red lentils", "dry red lentils", "red split lentils dried"] },
  { code: "13-556", row: "Houmous", names: ["hummus", "houmous", "humous", "humus", "classic hummus", "classic houmous"] },
  { code: "13-532", row: "Baked beans, canned in tomato sauce", names: ["baked beans", "tinned baked beans", "canned baked beans", "heinz baked beans", "baked beans in tomato sauce", "beans in tomato sauce", "beanz"] },
  { code: "13-063", row: "Beans, blackeye, whole, dried, boiled in unsalted water", names: ["black eyed peas", "black eyed beans", "black eye beans", "blackeye beans", "black eye peas", "tinned black eyed beans"] },
  { code: "13-042", row: "Beans, aduki, whole, dried, boiled in unsalted water", names: ["aduki beans", "tinned aduki beans"] },
  // A bean or vegetable burger took a beef one, and vegan sausages took pork.
  { code: "15-656", row: "Vegeburger, retail, grilled", names: ["veggie burger", "vegetable burger", "vegetarian burger", "vegan burger", "veggie burger patty", "bean burger", "plant based burger", "vege burger"] },
  { code: "15-658", row: "Sausages, vegetarian, baked/grilled", names: ["vegan sausage", "veggie sausage", "vegetarian sausage", "plant based sausage", "meat free sausage"] },

  // --- Grains, flour, bread and pastry ---
  {
    code: "11-861",
    row: "Rice, white, long grain, raw",
    // Bare "rice" took brown basmati.
    names: ["rice", "white rice", "long grain rice", "long grain white rice", "white long grain rice", "dry rice", "dry white rice"],
  },
  { code: "11-874", row: "Rice, Thai fragrant, raw", names: ["jasmine rice", "thai rice", "thai jasmine rice", "fragrant rice", "thai fragrant rice", "sticky rice", "sushi rice"] },
  { code: "11-875", row: "Rice, Thai fragrant, boiled in unsalted water", names: ["cooked jasmine rice", "sushi rice seasoned", "seasoned sushi rice", "jasmine rice cooked", "boiled jasmine rice", "cooked sushi rice", "cooked sticky rice"] },
  { code: "11-878", row: "Rice, white, Italian Arborio risotto, raw", names: ["arborio rice", "risotto rice", "carnaroli rice", "paella rice", "bomba rice"] },
  { code: "11-788", row: "Porridge oats, unfortified", names: ["dry oats", "dried oats", "old fashioned oats", "old fashioned rolled oats", "quick oats", "quick cooking oats", "jumbo oats", "jumbo rolled oats", "gluten free oats", "steel cut oats", "pinhead oats", "oatmeal", "instant oatmeal", "rolled oats", "porridge oats"] },
  { code: "11-907", row: "Wheatgerm", names: ["wheat germ", "wheatgerm", "toasted wheat germ"] },
  { code: "11-887", row: "Flour, wheat, bread/strong, white", names: ["bread flour", "strong flour", "strong white flour", "strong bread flour", "strong white bread flour", "white bread flour", "00 flour", "high gluten flour"] },
  // Refined starches are all about 88–92% starch and 350 kcal.
  { code: "11-1045", row: "Flour, corn", names: ["cornflour", "cornstarch", "corn starch", "potato starch", "potato flour", "sweet potato flour", "sweet potato starch", "tapioca starch", "tapioca flour"] },
  { code: "11-716", row: "Pasta, white, dried, raw", names: ["lasagne sheets", "lasagna sheets", "lasagna noodles", "dried lasagne sheets", "lasagne pasta", "pasta sheets", "elbow macaroni", "elbow pasta", "angel hair pasta"] },
  { code: "11-925", row: "Tortilla, wheat, soft", names: ["tortilla wrap mini", "mini tortilla wrap"] },
  { code: "11-011", row: "Cornmeal, sifted", names: ["cornmeal", "yellow cornmeal", "fine cornmeal", "grits", "corn grits", "dry polenta", "instant polenta", "quick cook polenta"] },
  { code: "11-886", row: "Flour, wheat, white, plain, soft", names: ["flour", "plain flour", "white flour", "plain white flour"] },
  { code: "11-895", row: "Flour, chapati, brown", names: ["atta", "atta flour", "chapati flour", "chapatti flour", "wholewheat atta"] },
  { code: "11-896", row: "Flour, gram", names: ["besan", "besan flour", "gram flour", "chickpea flour"] },
  { code: "11-459", row: "Chapatis, made without fat", names: ["roti", "chapati", "chapatti", "chapathi", "phulka"] },
  {
    code: "11-925",
    row: "Tortilla, wheat, soft",
    names: ["tortilla", "flour tortilla", "wheat tortilla", "white tortilla", "soft tortilla", "tortilla wrap", "flour tortilla wrap", "wrap", "white wrap", "soft flour tortilla", "burrito wrap"],
  },
  // "wholemeal bread" took wholemeal rolls.
  { code: "11-981", row: "Bread, wholemeal, average", names: ["wholemeal bread", "wholewheat bread", "wholemeal sliced bread", "sliced wholemeal bread", "wholemeal loaf", "100% wholewheat bread"] },
  { code: "11-982", row: "Bread, wholemeal, toasted", names: ["wholemeal toast", "wholewheat toast", "toasted wholemeal bread", "brown toast"] },
  { code: "11-971", row: "Bread, brown, average", names: ["brown bread", "sliced brown bread"] },
  { code: "11-1145", row: "Bread, white, average", names: ["white bread", "bread", "sandwich bread", "sliced white bread"] },
  { code: "11-978", row: "Bread, white, French stick", names: ["baguette", "french bread", "french stick", "french baguette", "white baguette"] },
  { code: "11-974", row: "Bread, pitta, white", names: ["pitta", "pitta bread", "white pitta", "white pitta bread", "mini pitta bread"] },
  // "burger bun" took a whole beef burger.
  { code: "11-1006", row: "Bread rolls, white, soft", names: ["burger bun", "hamburger bun", "white burger bun", "hot dog bun", "hot dog roll", "white roll", "bread roll", "soft white roll", "white bread roll", "bap", "dinner roll", "sesame burger bun", "slider bun"] },
  { code: "11-852", row: "Pastry, flaky/puff, retail, uncooked", names: ["puff pastry", "puff pastry sheet", "ready rolled puff pastry", "all butter puff pastry"] },
  { code: "11-851", row: "Pastry, shortcrust, retail, uncooked", names: ["shortcrust pastry", "shortcrust pastry sheet", "pie crust", "pie dough", "ready rolled shortcrust pastry", "pastry"] },
  { code: "11-855", row: "Pastry, filo, retail, uncooked", names: ["filo", "filo pastry", "filo pastry sheet", "filo sheet", "filo dough"] },

  { code: "11-761", row: "Breakfast cereal, malted wheat, fortified", names: ["shreddies", "malted wheat cereal"] },
  { code: "11-753", row: "Breakfast cereal, rice, chocolate flavoured, fortified", names: ["coco pops", "chocolate rice cereal", "cocoa krispies"] },

  // --- Dairy and eggs ---
  // UK milk is semi-skimmed unless it says otherwise; "milk" took 1% fat.
  { code: "12-313", row: "Milk, semi-skimmed, pasteurised, average", names: ["milk", "cows milk", "dairy milk"] },
  { code: "12-512", row: "Milk, 1% fat, pasteurised", names: ["1% milk", "1% fat milk"] },
  { code: "12-333", row: "Cream, fresh, whipping", names: ["whipping cream", "thickened cream", "cream for whipping"] },
  { code: "12-334", row: "Cream, fresh, double, including Jersey cream", names: ["double cream", "extra thick double cream"] },
  { code: "12-332", row: "Cream, fresh, single", names: ["single cream", "light cream", "pouring cream", "table cream"] },
  { code: "12-112", row: "Cream, half, fresh", names: ["half cream", "half and half"] },
  { code: "12-551", row: "Cheese, spreadable, full fat, soft, white", names: ["cream cheese", "full fat cream cheese", "soft cheese", "full fat soft cheese", "philadelphia", "philadelphia cheese", "plain cream cheese"] },
  // Any cheese CoFID didn't name by its first word took Caerphilly.
  { code: "12-526", row: "Cheese, Parmesan, fresh", names: ["parmesan", "parmesan cheese", "parmesan cheese grated", "parmigiano reggiano", "parmigiano", "grana padano", "pecorino", "pecorino romano"] },
  { code: "12-493", row: "Cheese, Emmental", names: ["swiss cheese", "emmental", "emmental cheese", "emmenthal", "jarlsberg", "swiss cheese slice"] },
  // "brie" took the rind on its own.
  { code: "12-344", row: "Cheese, Brie, with outer rind removed", names: ["brie", "brie cheese", "camembert", "camembert cheese"] },
  { code: "12-548", row: "Cheese, Cheddar type, '30% less fat'", names: ["reduced fat cheddar", "cheddar reduced fat", "reduced fat cheddar cheese", "light cheddar", "lighter cheddar", "30% less fat cheddar", "lighter mature cheddar"] },
  { code: "12-538", row: "Cheese, spreadable, medium fat, soft, white", names: ["light cream cheese", "reduced fat cream cheese", "light soft cheese", "reduced fat soft cheese", "philadelphia light", "light philadelphia", "neufchatel"] },
  { code: "12-541", row: "Cheese, spreadable, soft white, low fat", names: ["low fat cream cheese", "low fat soft cheese", "lightest soft cheese", "lightest cream cheese", "philadelphia lightest", "fat free cream cheese"] },
  { code: "12-527", row: "Cheese, processed, plain", names: ["american cheese", "american cheese slice", "processed cheese", "processed cheese slice", "burger cheese", "burger cheese slice"] },
  { code: "12-938", row: "Eggs, chicken, white, raw", names: ["egg white", "liquid egg white", "pasteurised egg white", "carton egg white"] },
  { code: "12-939", row: "Eggs, chicken, yolk, raw", names: ["egg yolk", "raw egg yolk"] },
  // "hard boiled eggs" took the boiled white.
  { code: "12-940", row: "Eggs, chicken, whole, boiled", names: ["boiled egg", "hard boiled egg", "soft boiled egg", "egg boiled", "egg hard boiled"] },
  { code: "12-522", row: "Milk, evaporated, whole", names: ["evaporated milk", "tinned evaporated milk"] },
  { code: "12-500", row: "Baking fat and margarine (75-90% fat), hard block", names: ["margarine", "block margarine", "baking margarine", "stork"] },
  { code: "12-504", row: "Fat spread, reduced fat (41-62%), not polyunsaturated", names: ["butter spread", "spreadable", "vegetable spread", "dairy free spread", "vegan butter", "vegan spread", "plant based butter", "dairy free butter"] },

  // UK soya milk is the lightly sweetened "original"; unsweetened says so.
  { code: "12-523", row: "Milk, soya, non-dairy alternative to milk, sweetened, fortified", names: ["soy milk", "soya milk", "sweetened soya milk", "original soya milk", "soya drink"] },
  { code: "12-524", row: "Milk, soya, non-dairy alternative to milk, unsweetened, fortified", names: ["unsweetened soy milk", "unsweetened soya milk", "soya milk unsweetened", "no sugars soya milk"] },

  // --- Meat and fish ---
  // Raw mini fillets are breast; there is no raw breast row, so the cooked one is used at its raw weight.
  { code: "18-323", row: "Chicken, breast, grilled without skin, meat only", names: ["chicken breast", "chicken breast fillet", "chicken fillet", "chicken tender", "chicken tenderloin", "chicken mini fillet", "mini chicken fillet", "chicken cutlet", "grilled chicken breast", "cooked chicken breast"] },
  { code: "18-319", row: "Chicken, thighs, casseroled, meat only, diced", names: ["skinless chicken thigh", "skinless chicken thigh fillet", "chicken thigh fillet", "skinless and boneless chicken thigh", "skinless boneless chicken thigh"] },
  // "chicken" took corn-fed dark meat (143 kcal) and "raw chicken" took the skin (474).
  { code: "18-488", row: "Chicken, meat, average, raw", names: ["chicken", "chicken meat", "chicken piece", "chicken chunk"] },
  { code: "18-317", row: "Chicken, thighs, casseroled, meat and skin", names: ["chicken thigh"] },
  { code: "18-310", row: "Chicken, drumsticks, casseroled, meat only", names: ["chicken drumstick"] },
  { code: "18-295", row: "Chicken, wing quarter, raw, meat and skin", names: ["chicken wing"] },
  { code: "18-356", row: "Turkey, breast, fillet, grilled, meat only", names: ["turkey breast", "turkey breast fillet", "turkey fillet"] },
  { code: "19-020", row: "Ham, gammon joint, raw", names: ["gammon", "gammon joint", "gammon steak"] },
  { code: "18-341", row: "Chicken, whole, roasted, meat and skin", names: ["rotisserie chicken", "roast chicken", "roasted chicken", "whole roast chicken"] },
  { code: "18-331", row: "Chicken, meat, average, roasted", names: ["cooked chicken", "leftover chicken", "shredded chicken cooked", "cooked shredded chicken", "shredded chicken", "roast chicken meat", "leftover roast chicken"] },
  { code: "18-349", row: "Turkey, light meat, raw", names: ["turkey breast mince", "2% fat turkey mince", "turkey mince 2%", "turkey mince 2% fat", "turkey breast mince 2% fat", "extra lean turkey mince", "99% lean turkey mince", "diced turkey breast"] },
  { code: "18-354", row: "Turkey, mince, stewed", names: ["turkey mince", "lean turkey mince", "turkey thigh mince", "93% lean turkey mince", "7% fat turkey mince"] },
  { code: "19-497", row: "Bacon rashers, back, raw", names: ["back bacon", "bacon medallion", "canadian bacon", "back bacon rasher", "unsmoked back bacon", "smoked back bacon"] },
  // Sliced cooked ham; "deli ham" took a raw gammon joint.
  { code: "19-496", row: "Ham", names: ["ham", "deli ham", "ham slice", "sliced ham", "cooked ham", "honey roast ham", "wafer thin ham", "sandwich ham", "black forest ham", "lean ham"] },
  { code: "18-090", row: "Beef, topside, roasted well-done, lean", names: ["roast beef", "roast beef slice", "sliced roast beef", "deli roast beef", "cooked roast beef"] },
  { code: "18-007", row: "Beef, braising steak, raw, lean and fat", names: ["braising steak", "chuck roast", "chuck steak", "beef chuck", "beef chuck roast", "braising beef", "beef shin", "shin of beef", "beef shank", "pot roast"] },
  { code: "18-077", row: "Beef, stewing steak, raw, lean and fat", names: ["stewing steak", "stewing beef", "beef stew meat", "stew meat", "diced beef", "diced stewing beef", "beef stew cut", "casserole beef"] },
  { code: "18-024", row: "Beef, flank, raw, lean", names: ["flank steak", "bavette", "bavette steak", "beef flank steak", "beef flank"] },
  // Ribeye is cut from the fore-rib.
  { code: "18-029", row: "Beef, fore-rib/rib-roast, raw, lean and fat", names: ["ribeye", "ribeye steak", "beef ribeye steak", "beef ribeye"] },
  { code: "18-511", row: "Pork, fillet medallions, raw, lean and fat", names: ["pork fillet", "pork fillet medallions", "pork medallions"] },
  // "pork shoulder" took the lean-only hand joint (121 kcal).
  { code: "18-549", row: "Pork, shoulder joint (collar), raw, lean and fat", names: ["pork shoulder", "pork shoulder joint", "boneless pork shoulder", "pork butt", "boston butt"] },
  { code: "19-016", row: "Bacon rashers, streaky, raw", names: ["pancetta", "diced pancetta", "smoked pancetta", "cubed pancetta", "streaky bacon"] },
  {
    code: "16-387",
    row: "Prawns, king, raw",
    names: ["shrimp", "jumbo shrimp", "large shrimp", "king prawn", "tiger prawn", "raw shrimp", "raw prawn", "raw king prawn", "peeled shrimp", "peeled and deveined shrimp", "frozen shrimp", "frozen raw king prawns"],
  },
  // One plain word. Each of these scored best on something else: "chips" took
  // chocolate chip cookies, "toast" sesame prawn toast, "whole chicken" eggs,
  // "cheese" the rind of a Brie and "baked potato" a sweet potato.
  { code: "18-298", row: "Chicken, whole, raw, meat and skin, weighed with bone", names: ["whole chicken", "whole raw chicken", "chicken for roasting", "roasting chicken"] },
  { code: "18-350", row: "Turkey, meat, average, raw", names: ["turkey", "turkey meat"] },
  { code: "18-530", row: "Pork, diced, raw, lean and fat", names: ["pork", "diced pork", "pork pieces"] },
  { code: "18-478", row: "Lamb, average, raw, lean and fat", names: ["lamb", "lamb meat"] },
  { code: "18-064", row: "Beef, sirloin steak, raw, lean", names: ["steak", "beef steak"] },
  { code: "18-084", row: "Beef, topside, raw, lean", names: ["beef joint", "beef roasting joint", "roasting beef", "topside", "topside of beef", "beef topside"] },
  { code: "16-372", row: "Cod, flesh only, raw", names: ["fish", "fish fillet", "white fish", "white fish fillet"] },
  { code: "12-346", row: "Cheese, Cheddar, English", names: ["cheese", "grated cheese", "hard cheese", "cheese slice", "cheddar", "cheddar cheese", "mature cheddar", "extra mature cheddar", "mild cheddar"] },
  { code: "18-469", row: "Beef, mince, raw", names: ["mince", "beef mince", "minced beef", "minced meat"] },
  { code: "18-508", row: "Beef, mince, raw, extra lean", names: ["lean beef mince", "extra lean beef mince", "5% fat beef mince", "beef mince 5% fat", "5% beef mince", "beef mince 5%", "lean beef mince 5% fat", "5% fat lean beef mince", "93% lean beef mince", "95% lean beef mince", "96% lean beef mince"] },
  { code: "16-073", row: "Halibut, flesh only, raw", names: ["halibut", "halibut fillet", "halibut steak"] },
  { code: "13-529", row: "Sweetcorn kernels, canned in water, drained", names: ["sweetcorn", "corn", "corn kernel", "sweetcorn kernel", "tinned sweetcorn", "canned sweetcorn", "canned corn", "frozen sweetcorn", "frozen corn"] },
  { code: "13-508", row: "Sweetcorn, kernels, boiled 'on the cob' in unsalted water", names: ["corn on the cob", "corn cob", "corncob", "sweetcorn cob", "sweetcorn on the cob"] },
  { code: "13-514", row: "Beans, green, raw", names: ["french bean", "fine bean", "dwarf bean", "fine green bean"] },
  { code: "13-491", row: "Potatoes, old, baked, flesh and skin", names: ["baked potato", "jacket potato", "baked jacket potato"] },
  // Waffles, smiles and other shapes from the freezer.
  { code: "13-533", row: "Potato products, shaped, frozen, baked", names: ["potato waffle", "waffle potato", "frozen potato waffles", "potato smile", "potato smiley"] },
  // CoFID has no sauteed potato; roasted in oil is the nearest.
  { code: "13-534", row: "Potatoes, old, roasted in rapeseed oil", names: ["saute potato", "sauteed potato", "roasted potato", "oven roasted potato"] },
  { code: "13-555", row: "Potato chips, homemade, fried in rapeseed oil", names: ["chip", "homemade chips", "chunky chips", "fried potatoes"] },
  { code: "15-648", row: "Salad, green", names: ["salad", "green salad", "side salad"] },
  { code: "14-333", row: "Fruit salad, homemade", names: ["fruit", "fruit salad"] },
  { code: "14-326", row: "Citrus fruit, soft/easy peelers, flesh only", names: ["satsuma", "clementine", "tangerine", "mandarin", "mandarin orange", "easy peeler", "easy peelers"] },
  { code: "13-660", row: "Beans, red kidney, canned in water, re-heated, drained", names: ["mixed bean", "tinned mixed beans", "canned mixed beans", "mixed bean salad tin"] },
  // Shop mixes are mostly sunflower and pumpkin (576 and 565 kcal).
  { code: "14-845", row: "Sunflower seeds", names: ["mixed seed", "seed", "seed mix", "toasted mixed seeds"] },
  { code: "14-146", row: "Mandarin oranges, canned in juice, whole contents", names: ["tinned mandarin", "mandarin segment", "mandarin segments in juice", "mandarins in juice", "tinned mandarin segments"] },
  { code: "11-1001", row: "Bread, white, toasted", names: ["toast", "white toast"] },
  { code: "11-820", row: "Cream crackers", names: ["cracker", "cream cracker"] },
  { code: "11-799", row: "Biscuits, digestive, plain", names: ["biscuit", "digestive", "digestive biscuit", "plain digestive"] },
  { code: "12-519", row: "Custard, made up with semi-skimmed milk", names: ["custard"] },
  { code: "12-184", row: "Yogurt, whole milk, plain", names: ["yogurt", "natural yogurt", "full fat natural yogurt", "whole milk yogurt"] },
  { code: "12-375", row: "Yogurt, whole milk, fruit", names: ["fruit yogurt", "yogurt with fruit"] },
  { code: "17-063", row: "Sugar, white", names: ["sugar", "white sugar", "granulated sugar", "caster sugar"] },
  { code: "17-491", row: "Chocolate, plain", names: ["chocolate", "plain chocolate", "chocolate chip", "dark chocolate chips", "plain chocolate chips"] },
  { code: "17-712", row: "Soup, vegetable, canned", names: ["soup", "vegetable soup"] },
  { code: "17-752", row: "Wine, red", names: ["wine", "red wine"] },
  { code: "17-692", row: "Popcorn, salted, retail", names: ["popcorn", "salted popcorn"] },
  // Dishes, drinks and sauces by their plain names, as you'd eat them.
  { code: "19-565", row: "Curry, chicken korma, homemade", names: ["chicken korma", "korma", "chicken korma curry"] },
  { code: "19-545", row: "Burger, cheeseburger, takeaway", names: ["cheeseburger", "cheese burger"] },
  { code: "19-626", row: "Shepherd's pie, homemade", names: ["shepherds pie", "shepherd's pie"] },
  { code: "11-998", row: "Papadums, takeaway", names: ["poppadom", "papadum", "papad", "pappadom", "popadom"] },
  { code: "12-514", row: "Pudding, rice, homemade, with semi-skimmed milk", names: ["rice pudding", "homemade rice pudding"] },
  { code: "12-580", row: "Pudding, rice, canned", names: ["tinned rice pudding", "canned rice pudding"] },
  { code: "12-946", row: "Omelette, plain, homemade", names: ["omelette", "plain omelette", "omelet"] },
  { code: "12-936", row: "Quiche, Lorraine, shortcrust pastry, retail", names: ["quiche", "quiche lorraine"] },
  { code: "12-508", row: "Ice cream, dairy, vanilla, soft scoop", names: ["ice cream", "vanilla ice cream"] },
  { code: "12-237", row: "Jelly, made with water", names: ["jelly"] },
  { code: "11-827", row: "Scones, plain, retail", names: ["scone", "plain scone"] },
  { code: "11-993", row: "Scones, fruit, retail", names: ["fruit scone"] },
  { code: "11-738", row: "Muffins, American, not chocolate, retail", names: ["muffin", "blueberry muffin"] },
  { code: "11-750", row: "Breakfast cereal, rice, toasted/crisp, fortified", names: ["rice krispies", "puffed rice cereal", "crisped rice cereal", "rice pops", "rice crispies"] },
  { code: "17-790", row: "Drinking chocolate powder, made up with semi-skimmed milk", names: ["hot chocolate", "hot chocolate drink", "cocoa drink"] },
  { code: "17-498", row: "Drinking chocolate, powder", names: ["drinking chocolate", "hot chocolate powder", "drinking chocolate powder"] },
  { code: "17-725", row: "Gravy instant granules, made up with water", names: ["gravy", "chicken gravy", "beef gravy", "vegetable gravy", "onion gravy"] },
  { code: "17-724", row: "Gravy instant granules", names: ["gravy granule", "bisto", "gravy powder", "bisto gravy granules"] },
  { code: "17-667", row: "White sauce, savoury, made with semi-skimmed milk, homemade", names: ["bechamel", "bechamel sauce", "white sauce"] },
  { code: "17-701", row: "Dressing, French", names: ["vinaigrette", "french dressing"] },
  { code: "17-314", row: "Horseradish sauce", names: ["horseradish sauce", "creamed horseradish"] },
  { code: "17-515", row: "Stock cubes, beef", names: ["oxo cube", "beef oxo cube", "beef stock cube"] },
  { code: "12-521", row: "Milk, skimmed, dried, fortified", names: ["milk powder", "skimmed milk powder", "dried milk powder", "dried skimmed milk", "powdered milk", "nonfat dry milk"] },
  { code: "17-644", row: "Tortilla chips fried in sunflower oil", names: ["nacho", "nacho chips", "tortilla chip", "corn chips", "doritos"] },
  { code: "15-661", row: "Vegetable stir fry mix, fried in rapeseed oil", names: ["stir fry", "stir fry vegetables", "stir fry veg", "vegetable stir fry", "stir fry mix"] },
  { code: "13-038", row: "Potato croquettes, fried in blended oil", names: ["croquette", "potato croquette"] },
  { code: "16-416", row: "Tuna, canned in brine, drained", names: ["tinned tuna", "canned tuna", "tuna in brine", "tinned tuna in brine", "canned tuna in brine", "tuna chunk", "tuna chunks in brine", "tuna steak in brine", "tuna flake", "tuna tin", "tin of tuna"] },
  {
    code: "16-417",
    row: "Tuna, canned in sunflower oil, drained",
    names: ["tuna in oil", "tuna in olive oil", "tuna in extra virgin olive oil", "tuna in sunflower oil", "tinned tuna in oil", "tinned tuna in olive oil", "tuna chunks in oil", "tuna chunks in olive oil", "tuna chunks in sunflower oil"],
  },
  // In crumbs or batter. These took the plain raw meat or fish: nuggets were 108 kcal per 100 g against 256.
  // "fried chicken" took a fried egg ("Eggs, chicken, whole, fried").
  { code: "18-501", row: "Chicken pieces, coated, takeaway", names: ["fried chicken", "southern fried chicken", "fried chicken piece", "kfc chicken"] },
  { code: "18-503", row: "Chicken/turkey pieces, coated, baked", names: ["chicken nugget", "chicken goujon", "chicken dipper", "popcorn chicken", "breaded chicken pieces", "breaded chicken goujons", "turkey dinosaurs", "breaded turkey"] },
  {
    code: "18-504",
    row: "Chicken breast/steak, coated, baked",
    names: ["breaded chicken", "breaded chicken breast", "breaded chicken fillet", "breaded chicken steak", "battered chicken", "chicken in breadcrumbs", "chicken in batter", "chicken breast in breadcrumbs", "chicken schnitzel", "breaded turkey steak"],
  },
  { code: "16-370", row: "Cod, in breadcrumbs, baked", names: ["breaded cod", "breaded cod fillet", "cod in breadcrumbs", "cod fillet in breadcrumbs", "breaded fish", "breaded fish fillet", "breaded white fish", "breaded white fish fillet", "fish in breadcrumbs"] },
  { code: "16-369", row: "Cod, in batter, baked", names: ["battered cod", "battered cod fillet", "cod in batter", "cod fillet in batter", "battered fish", "battered fish fillet", "fish in batter"] },
  { code: "16-403", row: "Plaice, in breadcrumbs, baked", names: ["breaded plaice", "breaded plaice fillet", "plaice in breadcrumbs"] },
  // CoFID has no tinned cherries; stewed with sugar is the nearest. They took glacé cherries, 294 kcal.
  { code: "14-063", row: "Cherries, stewed with sugar", names: ["cherries in syrup", "tinned cherry", "canned cherry", "black cherries in syrup", "pitted cherries in syrup"] },
  { code: "16-415", row: "Seafood sticks", names: ["crab stick", "seafood stick", "surimi", "imitation crab", "imitation crab meat", "crabstick"] },
  { code: "16-389", row: "Prawns, king, purchased cooked", names: ["cooked shrimp", "cooked prawn", "cooked king prawn", "cooked and peeled prawn"] },
  { code: "19-495", row: "Frankfurter", names: ["frankfurter", "hot dog", "hot dog sausage", "hot dog tin", "tinned hot dogs", "wiener", "wieners"] },
  // Salt cod is soaked and boiled before it is eaten; this is the row for it.
  { code: "16-490", row: "Cod, dried, salted, boiled", names: ["saltfish", "salt fish", "salt cod", "salted cod", "bacalao", "bacalhau", "salted codfish"] },
  { code: "16-395", row: "Trout, rainbow, flesh only, raw", names: ["trout", "trout fillet", "rainbow trout", "rainbow trout fillet"] },
  { code: "16-441", row: "Crab, purchased cooked", names: ["crab", "crab meat", "crabmeat", "dressed crab"] },
  { code: "16-392", row: "Crab, white meat, purchased cooked", names: ["white crab", "white crab meat", "lump crab meat", "lump crab"] },

  // --- Nuts, coconut, chocolate and sugar ---
  // "almonds" took flaked and ground.
  { code: "14-896", row: "Almonds, whole kernels", names: ["almond", "whole almond", "raw almond", "unsalted almond", "natural almond"] },
  { code: "14-870", row: "Almonds, flaked and ground", names: ["ground almond", "almond flour", "almond meal", "flaked almond", "slivered almond", "sliced almond"] },
  // "coconut milk" took a 22 kcal row for the liquid inside a coconut.
  { code: "14-889", row: "Coconut milk, retail", names: ["coconut milk", "full fat coconut milk", "tinned coconut milk", "canned coconut milk", "coconut milk tin", "tinned full fat coconut milk"] },
  {
    code: "14-890",
    row: "Coconut milk, reduced fat, retail",
    names: ["light coconut milk", "reduced fat coconut milk", "low fat coconut milk", "lite coconut milk", "half fat coconut milk", "tinned light coconut milk", "canned light coconut milk", "light tinned coconut milk"],
  },
  { code: "17-491", row: "Chocolate, plain", names: ["dark chocolate", "plain chocolate", "dark chocolate chips", "semi sweet chocolate", "semi sweet chocolate chips", "bittersweet chocolate"] },
  { code: "17-062", row: "Sugar, icing", names: ["icing sugar"] },
  // "coconut sugar" took desiccated coconut. It is sucrose, like brown sugar.
  { code: "17-060", row: "Sugar, brown", names: ["brown sugar", "coconut sugar", "coconut palm sugar", "palm sugar", "muscovado sugar", "demerara sugar", "jaggery", "light brown sugar", "dark brown sugar", "soft brown sugar"] },

  // --- Oils, sauces, stock and baking ---
  { code: "17-671", row: "Potato crisps, fried in sunflower oil", names: ["crisps", "potato crisps", "ready salted crisps", "potato chips", "salted crisps", "walkers crisps", "walkers ready salted crisps", "kettle chips", "sweet potato crisps"] },
  { code: "13-590", row: "Onions, dried, raw", names: ["onion powder", "onion granules", "dried onion", "dried onion powder", "dried minced onion", "onion flakes"] },
  { code: "11-905", row: "Polenta, hydrated, raw", names: ["ready made polenta", "cooked polenta", "polenta cooked", "ready to eat polenta", "polenta tube", "precooked polenta"] },
  { code: "11-011", row: "Cornmeal, sifted", names: ["polenta", "dry polenta", "dried polenta", "quick cook polenta", "instant polenta", "polenta cornmeal", "cornmeal", "yellow cornmeal"] },
  // "oil" took coconut oil, which is 87% saturated; "cooking oil" took corn.
  { code: "17-686", row: "Oil, vegetable, average", names: ["oil", "cooking oil", "neutral oil", "vegetable oil", "frying oil", "oil for frying", "oil for cooking"] },
  { code: "17-041", row: "Oil, rapeseed", names: ["rapeseed oil", "canola oil", "canola", "cold pressed rapeseed oil"] },
  // Avocado oil is closest to olive (USDA: 12% and 14% saturated); MCT oil is refined from coconut.
  { code: "17-038", row: "Oil, olive", names: ["avocado oil"] },
  { code: "17-031", row: "Oil, coconut", names: ["mct oil"] },
  { code: "12-501", row: "Cooking fat, compound, not polyunsaturated", names: ["shortening", "vegetable shortening", "crisco", "trex"] },
  { code: "17-654", row: "Mayonnaise, standard, retail", names: ["mayonnaise", "mayo", "full fat mayonnaise"] },
  { code: "17-679", row: "Mayonnaise, reduced fat", names: ["light mayonnaise", "light mayo", "reduced fat mayonnaise", "low fat mayonnaise", "low fat mayo", "reduced fat mayo"] },
  { code: "17-681", row: "Stock, chicken, ready made, retail", names: ["chicken stock", "chicken stock ready made", "low sodium chicken stock", "reduced sodium chicken stock", "hot chicken stock"] },
  // "tamari" took tamarind.
  { code: "17-721", row: "Soy sauce, light and dark varieties", names: ["soy sauce", "soya sauce", "tamari", "tamari sauce", "tamari soy sauce", "light soy sauce", "dark soy sauce", "low sodium soy sauce", "reduced salt soy sauce", "gluten free soy sauce", "shoyu"] },
  { code: "17-720", row: "Curry paste", names: ["curry paste", "tikka masala paste", "tikka paste", "balti paste", "madras paste", "madras curry paste", "korma paste", "korma curry paste", "rogan josh paste", "tikka curry paste", "jalfrezi paste", "indian curry paste"] },
  { code: "17-722", row: "Tartare sauce", names: ["tartare sauce", "tartar sauce"] },
  { code: "17-619", row: "Sauce, pasta, tomato based, napoletana", names: ["marinara sauce", "marinara", "tomato pasta sauce", "tomato and basil sauce", "tomato basil sauce", "spaghetti sauce", "pizza sauce"] },
  { code: "13-884", row: "Mixed herbs, dried", names: ["mixed herbs", "dried mixed herbs", "italian seasoning", "italian herbs", "dried italian herbs", "herbes de provence"] },
  { code: "13-806", row: "Bay leaf, dried", names: ["bay leaf", "dried bay leaf", "bay", "bay leaves"] },
  { code: "13-873", row: "Chilli powder", names: ["chilli powder", "mild chilli powder", "hot chilli powder", "ancho chilli powder", "chipotle powder", "cayenne", "cayenne pepper", "ground cayenne pepper"] },
  { code: "17-356", row: "Bicarbonate of soda", names: ["bicarbonate of soda", "baking soda", "bicarb", "bicarb of soda", "sodium bicarbonate"] },
  { code: "17-360", row: "Gelatine", names: ["gelatine", "gelatin", "gelatine powder", "gelatin powder", "powdered gelatine", "powdered gelatin", "unflavored gelatin"] },
  { code: "13-856", row: "Tamarind pulp, flesh only", names: ["tamarind pulp", "tamarind block"] },

  // Star anise tastes of the same oil as anise seed, and is used by the pod.
  { code: "13-802", row: "Anise seeds", names: ["star anise", "star anise whole", "aniseed", "anise seed"] },
  // Ground mixes of much the same spices; CoFID has none of these three.
  { code: "13-876", row: "Curry powder", names: ["ras el hanout", "berbere", "berbere spice", "baharat"] },

  // --- Drinks ---
  { code: "17-175", row: "Cola", names: ["cola", "coke", "coca cola", "pepsi"] },
  {
    code: "17-505",
    row: "Cola, diet",
    names: ["diet cola", "diet coke", "coke zero", "coca cola zero", "coke zero sugar", "coca cola zero sugar", "zero sugar cola", "zero cola", "pepsi max", "diet pepsi", "sugar free cola"],
  },
  { code: "17-749", row: "Lager, standard", names: ["lager", "beer", "lager beer", "pale lager", "pilsner"] },
  { code: "17-757", row: "Wine, white, sparkling", names: ["prosecco", "champagne", "cava", "sparkling wine"] },
  // "gin" took aubergine.
  { code: "17-247", row: "Spirits, 40% volume", names: ["gin", "vodka", "whisky", "whiskey", "rum", "white rum", "dark rum", "tequila", "brandy", "bourbon", "cognac", "scotch"] },
  { code: "17-153", row: "Coffee, infusion, strong", names: ["espresso", "espresso shot", "shot of espresso", "strong coffee"] },
];

function buildIndex(rows: readonly EverydayRow[]): Map<string, EverydayRow> {
  const index = new Map<string, EverydayRow>();
  for (const entry of rows) {
    for (const name of entry.names) {
      const key = nameKey(name);
      const taken = index.get(key);
      if (taken && taken.code !== entry.code) {
        throw new Error(`everydayNames: "${name}" is listed for both ${taken.code} and ${entry.code}`);
      }
      index.set(key, entry);
    }
  }
  return index;
}

const COFID_BY_NAME = buildIndex(EVERYDAY_COFID_ROWS);

/** Find a whole name in an index built with the same keys, with neutral words dropped if needed. */
export function findByEverydayName<T>(index: ReadonlyMap<string, T>, name: string): T | null {
  const key = nameKey(name);
  return index.get(key) ?? index.get(neutralKey(key)) ?? null;
}

/** The index key for a name (for other tables that match whole names this way). */
export function everydayNameKey(name: string): string {
  return nameKey(name);
}

/** The CoFID code for an everyday whole name, or null to search CoFID as usual. */
export function everydayCofidCode(name: string): string | null {
  return findByEverydayName(COFID_BY_NAME, name)?.code ?? null;
}
