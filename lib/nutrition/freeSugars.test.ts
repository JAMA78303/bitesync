import { cofidFreeSugarG, sugarGramsTowardFreeSugarLimit } from "@/lib/nutrition/freeSugars";

function assertEq(actual: number, expected: number, label: string): void {
  if (Math.abs(actual - expected) > 0.001) {
    throw new Error(`${label}: expected ${expected}, got ${actual}`);
  }
}

assertEq(sugarGramsTowardFreeSugarLimit("banana", 12), 0, "whole fruit excluded");
assertEq(sugarGramsTowardFreeSugarLimit("greek yogurt", 5.4), 0, "lactose excluded");
assertEq(sugarGramsTowardFreeSugarLimit("tomato", 4), 0, "vegetable excluded");
assertEq(sugarGramsTowardFreeSugarLimit("honey", 8), 8, "added sugar counts");
// SACN/PHE: the sugars naturally in nuts and cereal grains are not free sugars.
// These two counted in full until Dec 2026, about 6 g a day on a typical plan.
assertEq(sugarGramsTowardFreeSugarLimit("peanut butter", 2.3), 0, "nuts' own sugar excluded");
assertEq(sugarGramsTowardFreeSugarLimit("wholemeal bread", 5.8), 0, "the grain's own sugar excluded");

// Plurals are whole fruit too (the regex used to need the exact singular).
assertEq(sugarGramsTowardFreeSugarLimit("strawberries", 4.9), 0, "strawberries excluded");
assertEq(sugarGramsTowardFreeSugarLimit("strawberry", 4.9), 0, "strawberry excluded");
assertEq(sugarGramsTowardFreeSugarLimit("apples", 11.8), 0, "apples excluded");
assertEq(sugarGramsTowardFreeSugarLimit("blueberries", 10), 0, "blueberries excluded");
assertEq(sugarGramsTowardFreeSugarLimit("raspberries", 4.4), 0, "raspberries excluded");
assertEq(sugarGramsTowardFreeSugarLimit("cherries", 14.6), 0, "cherries excluded");
assertEq(sugarGramsTowardFreeSugarLimit("peaches", 8.4), 0, "peaches excluded");
assertEq(sugarGramsTowardFreeSugarLimit("2 ripe bananas", 24), 0, "bananas excluded");

// Juices, preserves and syrups are free sugars even when they name a fruit or vegetable.
assertEq(sugarGramsTowardFreeSugarLimit("apple juice", 9.7), 9.7, "apple juice counts");
assertEq(sugarGramsTowardFreeSugarLimit("orange juice", 8.6), 8.6, "orange juice counts");
assertEq(sugarGramsTowardFreeSugarLimit("tomato juice", 3), 3, "vegetable juice counts");
assertEq(sugarGramsTowardFreeSugarLimit("juice of 1 lemon", 2.5), 2.5, "lemon juice counts");
assertEq(sugarGramsTowardFreeSugarLimit("strawberry jam", 69), 69, "jam counts");
assertEq(sugarGramsTowardFreeSugarLimit("lemon curd", 52.5), 52.5, "lemon curd counts");
assertEq(sugarGramsTowardFreeSugarLimit("tomato ketchup", 27.5), 27.5, "ketchup counts");
assertEq(sugarGramsTowardFreeSugarLimit("mango smoothie", 12), 12, "smoothie counts");

// Lactose is still excluded.
assertEq(sugarGramsTowardFreeSugarLimit("semi skimmed milk", 5), 0, "milk excluded");

// "Milk" in a name isn't always milk: chocolate and plant drinks have free sugars.
assertEq(sugarGramsTowardFreeSugarLimit("milk chocolate", 56), 56, "milk chocolate counts");
assertEq(sugarGramsTowardFreeSugarLimit("oat milk", 4), 4, "oat drink counts");
assertEq(sugarGramsTowardFreeSugarLimit("condensed milk", 55), 55, "condensed milk counts");
assertEq(sugarGramsTowardFreeSugarLimit("strawberry yogurt", 12), 7.3, "flavoured yogurt less its lactose");
for (const name of ["sugar snap peas", "raisins", "medjool dates", "no added sugar peanut butter", "rice cakes", "whey protein", "tofu"]) {
  assertEq(sugarGramsTowardFreeSugarLimit(name, 5), 0, `${name} excluded`);
}
for (const name of ["dried cranberries", "tomato puree", "passata", "baked beans", "soy sauce", "protein bar", "granola", "coconut sugar"]) {
  assertEq(sugarGramsTowardFreeSugarLimit(name, 5), 5, `${name} counts`);
}

// With a CoFID row, its food group decides.
for (const [group, row, total, free] of [
  ["AF", "Bread, wholemeal, average", 2.8, 0],
  ["AP", "Currant buns, retail", 16, 16],
  ["AI", "Muesli, Swiss style, no added sugar or salt, unfortified", 13, 0],
  ["AI", "Breakfast cereal, cornflakes, frosted, fortified", 38.3, 38.3],
  ["AM", "Oatcakes, plain, retail", 3.2, 0],
  ["BAH", "Milk, semi-skimmed, pasteurised, average", 4.7, 0],
  ["BN", "Yogurt, Greek style, plain", 4.8, 0],
  ["BN", "Yogurt, whole milk, fruit", 16.6, 11.9],
  ["BC", "Milk, soya, non-dairy alternative to milk, sweetened, fortified", 2.2, 2.2],
  ["DB", "Baked beans, canned in tomato sauce", 4.8, 4.8],
  ["DG", "Tomato puree", 12.9, 12.9],
  ["DG", "Carrots, old, raw", 7.2, 0],
  ["FA", "Dates, dried, flesh and skin", 58, 0],
  ["FA", "Pears, canned in juice, whole contents", 8.5, 3.4],
  ["FC", "Orange juice, chilled", 8.6, 8.6],
  ["GA", "Peanut butter, smooth", 6.7, 0],
  ["SC", "Honey", 76.4, 76.4],
  ["SEA", "Chocolate, milk", 56, 56],
  ["WCD", "White sauce, savoury, made with whole milk, homemade", 4.9, 0],
  ["WCN", "Tomato ketchup", 27.5, 27.5],
  ["MCA", "Chicken, breast, grilled without skin, meat only", 0, 0],
] as const) {
  assertEq(cofidFreeSugarG(group, row, total), free, `CoFID ${row}`);
}

console.log("freeSugars.test.ts: all assertions passed");
