/**
 * Rows our copy of CoFID has wrong.
 *
 * CoFID 2021 uses code 13-669 for two foods: "Watercress, raw" and, further
 * down, a second row. The import is keyed on the code, so the second row's
 * vitamins and minerals replaced watercress's: 24 mg calcium per 100 g against
 * the 138 mg CoFID states, and no vitamin C against 62 mg. Every other value
 * in the import was checked against the official spreadsheet on 15 Dec 2026
 * (34,644 vitamin and mineral values and 17,322 macros) and matches.
 */
type Correctable = { food_code: string; food_name: string };

const CORRECTIONS: Readonly<Record<string, { food_name: string; values: Record<string, number> }>> = {
  "13-669": {
    food_name: "Watercress, raw",
    values: {
      vitamin_a_ug: 265,
      retinol_ug: 0,
      vitamin_c_mg: 62,
      vitamin_d_ug: 0,
      vitamin_b12_ug: 0,
      folate_ug: 43,
      vitamin_e_mg: 1.46,
      thiamin_mg: 0.16,
      riboflavin_mg: 0.06,
      niacin_mg: 0.8,
      vitamin_b6_mg: 0.23,
      iron_mg: 0.72,
      calcium_mg: 138,
      zinc_mg: 0.5,
      magnesium_mg: 16,
      potassium_mg: 300,
      phosphorus_mg: 61,
      selenium_ug: 1,
      iodine_ug: 7,
      sodium_mg: 37,
      salt_g: 0.0925,
    },
  },
};

/** The row with any known import error put right. */
export function correctCofidRow<T extends Correctable>(row: T): T {
  const fix = CORRECTIONS[row.food_code];
  if (!fix || fix.food_name !== row.food_name) return row;
  return { ...row, ...Object.fromEntries(Object.entries(fix.values).filter(([k]) => k in row)) };
}
