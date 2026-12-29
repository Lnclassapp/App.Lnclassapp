/** Le plus grand nombre qu'une colonne `integer` de PostgreSQL sait garder ; au-delà, la base lève une erreur. */
const COLUMN_INTEGER_MAX = 2_147_483_647

/** Un nombre reçu du navigateur, à garder tel quel : entier, positif ou nul, et que la colonne sait tenir. */
export const isStorableCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= COLUMN_INTEGER_MAX
