/**
 * Free sugars, the sugars the UK limit of 30 g a day is about.
 *
 * The definition (SACN 2015, applied by Public Health England in 2018): every
 * sugar added to food, plus the sugars in honey, syrups, fruit and vegetable
 * juices and purées, and in drinks other than milk. The sugars that are
 * naturally in milk and dairy, whole fruit and vegetables (dried and canned
 * too), cereal grains, nuts and seeds are NOT free sugars.
 *
 * Food tables only give total sugars, so this works out the share that counts:
 * from CoFID's food group when the ingredient has a CoFID row, otherwise from
 * its name.
 */

/** Lactose per 100 g of yogurt, milk drinks and milk puddings: what plain milk has. */
const LACTOSE_G = 4.7;
/** Juice or syrup's share of a tin of fruit (a UK 820 g tin holds about 480 g of fruit). */
const TIN_LIQUID_SHARE = 0.4;

const isGroup = (group: string, ...prefixes: string[]) => prefixes.some((p) => group.startsWith(p));
const aboveLactose = (total: number) => Math.max(0, total - LACTOSE_G);

/** Free sugars per 100 g of a CoFID row, from its food group, name and total sugars. */
export function cofidFreeSugarG(foodGroup: string | null, foodName: string, totalSugarG: number): number {
  if (!(totalSugarG > 0)) return 0;
  const group = (foodGroup ?? "").toUpperCase();
  const name = foodName.toLowerCase();

  // Cereals. Flour, rice, pasta, plain bread and pastry have the grain's own sugars.
  if (isGroup(group, "AI", "AK", "AN", "AP", "AS")) {
    // Plain cereals: "Porridge oats", "Shredded Wheat", muesli with no added sugar.
    if (/\bporridge oats\b|\bno added sugar\b/.test(name) || totalSugarG < 2) return 0;
    return totalSugarG;
  }
  if (isGroup(group, "AM")) {
    return /\b(crackers?|crispbread|oatcakes?|breadsticks?|matzos?|water biscuits|rice cakes?)\b/.test(name) ? 0 : totalSugarG;
  }
  if (isGroup(group, "AF", "AG")) {
    return /\b(malt loaf|malt bread|fruit|currant|sweet|iced|croissants?|brioche|milk bread)\b/.test(name) ? totalSugarG : 0;
  }
  if (isGroup(group, "A")) return /\bin tomato sauce\b/.test(name) ? totalSugarG : 0;

  // Milk and dairy: lactose doesn't count, sugar added to it does.
  if (isGroup(group, "B")) {
    if (/\bsoya\b|\bnon-dairy\b|\bcream substitute\b/.test(name)) return totalSugarG;
    if (isGroup(group, "BH", "BN", "BP", "BR") || /\b(flavoured|milkshake|milk shake|sweetened|spray)\b/.test(name)) {
      if (/\bplain\b|\bnatural\b|\btzatziki\b/.test(name)) return 0;
      if (/\bgreek style\b/.test(name) && !/\b(fruit|honey|flavou?red)\b/.test(name)) return 0;
      return aboveLactose(totalSugarG);
    }
    return 0;
  }

  // Vegetables and pulses: their own sugars, unless puréed or in a sweetened sauce.
  if (isGroup(group, "DR")) return 0;
  if (isGroup(group, "D")) {
    return /\bpur[eé]e\b|\bbaked beans\b|\bin (?:tomato|barbecue) sauce\b|\bwith added sugar\b/.test(name) && !/\bre-fried\b/.test(name)
      ? totalSugarG
      : 0;
  }

  // Fruit: whole, dried or stewed without sugar counts 0. Juice counts in full.
  if (isGroup(group, "FC")) return totalSugarG;
  if (isGroup(group, "F")) {
    if (/\bjuice\b/.test(name) && !/\bcanned in\b/.test(name)) return totalSugarG;
    if (/\bcanned in (?:syrup|juice|light syrup|heavy syrup)\b/.test(name)) {
      return /\bdrained\b/.test(name) ? 0 : totalSugarG * TIN_LIQUID_SHARE;
    }
    if (/\bwith sugar\b|\bwith added sugar\b|\bpie filling\b|\bglac[eé]\b|\bcandied\b/.test(name)) return totalSugarG;
    return 0;
  }

  if (isGroup(group, "G")) return /\b(sugar|honey|chocolate|sweetened|coated|marzipan)\b/.test(name) ? totalSugarG : 0;
  if (/\b(macaroon|meringue)\b/.test(name)) return totalSugarG;
  // Eggs, herbs and spices, fish, meat and fats.
  if (isGroup(group, "C", "H", "J", "M", "O")) return 0;

  // Savoury snacks: potato, corn and pulses, unless sweetened.
  if (isGroup(group, "SN")) return /\b(candied|sweet|toffee)\b/.test(name) ? totalSugarG : 0;
  // Tea and coffee: any sugars are the milk's.
  if (isGroup(group, "PA") && /^(?:tea|coffee), (?!irish)/.test(name)) return 0;
  // White, cheese, onion and bread sauces are milk and flour; the sweet ones have sugar too.
  if (isGroup(group, "WCD") && /\b(white|cheese|onion|bread|bechamel) sauce\b/.test(name)) {
    return /\bsweet\b/.test(name) ? aboveLactose(totalSugarG) : 0;
  }
  // Other drinks, alcohol, sugars, sweets, sauces and soups.
  return totalSugarG;
}

/** A name that says no sugar was added, so the word "sugar" in it means nothing. */
const NO_ADDED_SUGAR = /\b(?:no added sugars?|no sugar|without sugar|unsweetened|sugar[- ]free|zero sugar|low sugar|reduced sugar)\b/g;

/** Oat, almond and other plant drinks: a drink, and not milk. Tinned coconut milk is cooked with, not drunk. */
const PLANT_DRINK = /\b(?:oat|almond|soya|soy|rice|hemp|cashew|pea|hazelnut|plant)(?: protein| nut| seed)? (?:milk|drink)s?\b/;

/** Foods whose sugar is added, or is a syrup, purée, jam or sauce, whatever else the name says. */
const SWEETENED =
  /\b(?:chocolate|cocoa|honey|syrups?|molasses|treacle|agave|sugar(?! snaps?)|jam|jelly|marmalade|curd|ketchup|sauces?|paste|passata|chutney|relish|soup|hoops|baked beans|jerky|ice cream|gelato|sorbet|kulfi|cakes?(?<!rice cakes?)|cookies?|biscuits?|brownies?|(?<!english )muffins?|brioche|pastry|doughnuts?|donuts?|croissants?|scones?|teacakes?|hot cross buns?|fruit loaf|tarts?|pies?|graham crackers?|ginger nuts?|short(?:bread|cake)|malted milk|flapjacks?|granola|cereal|bran flakes|krispies|frosties|(?:protein|cereal|snack|energy|granola) (?:bars?|balls?)|sweets|candy|caramel|toffee|fudge|coated|biscoff|nutella|custard|pudding|dessert|dressing|glaze|condensed|juices?|smoothies?|concentrate|nectar|cordial|drinks?|cola|lemonade|coconut water|aminos|craisins|dried cranberr(?:y|ies)|sweetened)\b|\bpur[eé]e/;

/** Milk, yogurt, cream and cheese: lactose. */
const DAIRY =
  /\b(?:milk|buttermilk|kefir|yoghurts?|yogurts?|skyr|quark|labneh|ayran|lassi|tzatziki|raita|cream|creme fraiche|mascarpone|fromage frais|cheese|cheddar|feta|halloumi|paneer|ricotta|mozzarella|burrata|provolone|babybel|monterey jack|cotija|queso|parmesan|whey|casein)\b/;
/** Dairy sold with sugar or fruit in it. */
const FLAVOURED = /\b(?:strawberry|raspberry|vanilla|banana|fruit|flavou?red|toffee|peach|cherry|blueberry|mango|frozen)\b/;

/** Whole fruit, vegetables, pulses, grains, nuts, seeds, spices, meat and fish: their own sugars. */
const WHOLE_FOOD = new RegExp(
  `\\b(?:${[
    "bananas?|apples?|oranges?|pears?|peach(?:es)?|nectarines?|kiwis?|mango(?:e?s)?|pineapples?|grapes?|\\w*berr(?:y|ies)",
    "lemons?|limes?|avocados?|figs?|plums?|prunes?|apricots?|cherr(?:y|ies)|\\w*melons?|dates?|raisins?|sultanas?",
    "\\w*currants?|grapefruit|papaya|pomegranate|fruit|jackfruit|spinach|broccoli|carrots?|tomato(?:es)?|peppers?|chill(?:i|ies)",
    "onions?|shallots?|leeks?|garlic|cucumbers?|mushrooms?|enoki|courgettes?|zucchini|peas?|mange ?tout|corn|sweetcorn",
    "potato(?:es)?|lettuce|kale|aubergines?|eggplant|beetroots?|celery|celeriac|parsnips?|turnips?|swede|kohl ?rabi|artichokes?",
    "squash|pumpkin|okra|fennel|asparagus|cauliflower|cabbage|sprouts|chestnuts|lotus root|beans?|chickpeas?|lentils?|edamame",
    "hummus|houmous|falafel|tofu|tempeh|seitan|soya|veg(?:etables?)?|salad|hash browns?|bread|breadcrumbs|breadsticks|toast|loaf",
    "pittas?|naan|tortillas?|wraps?|bagels?|rolls?|buns?|crumpets?|english muffins?|ciabatta|focaccia|crackers?|crispbreads?",
    "ryvita|oatcakes?|rice cakes?|pizza (?:base|dough)|popcorn|crisps|pasta|spaghetti|penne|macaroni|lasagne|gnocchi|noodles?",
    "wontons?|rice|oats?|bran|flour|masa|quinoa|couscous|bulgur|barley|spelt|farro|millet|teff|amaranth|buckwheat|polenta|semolina",
    "nuts?|almonds?|cashews?|peanuts?|walnuts?|pecans?|pistachios?|hazelnuts?|coconut|seeds?|flaxseeds?|chia|hemp|tahini",
    "chicken|turkey|duck|goose|rabbit|venison|veal|beef|steak|pork|ham|bacon|sausages?|lamb|mince|burger|fish|salmon|tuna|prawns?|eggs?",
    "butter|oil|mayonnaise|olives?|stock|broth|paprika|turmeric|cinnamon|ginger|cumin|curry powder|anise|spices?|herbs?",
    "protein powder|isolate",
  ].join("|")})\\b`,
);

/** Grams of an ingredient's total sugars that count as free sugars, judged by its name alone. */
export function sugarGramsTowardFreeSugarLimit(ingredientName: string, totalSugarG: number): number {
  if (!(totalSugarG > 0)) return 0;
  const name = ingredientName.toLowerCase().trim();
  const plain = name.replace(NO_ADDED_SUGAR, " ");
  if (PLANT_DRINK.test(plain)) return totalSugarG;
  // "Peanut butter" and "curry paste" both end in a spread; only the paste is sweetened.
  if (SWEETENED.test(plain)) return totalSugarG;
  if (DAIRY.test(plain)) return FLAVOURED.test(plain) ? aboveLactose(totalSugarG) : 0;
  if (WHOLE_FOOD.test(plain)) return 0;
  return totalSugarG;
}
