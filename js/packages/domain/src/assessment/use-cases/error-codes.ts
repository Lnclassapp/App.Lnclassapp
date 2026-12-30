import type { Errors } from "../../shared/errors.ts"

/** Les codes seuls de chaque champ, sans leurs valeurs (error.type de Rails). */
export const errorCodes = (errors: Errors): Record<string, readonly string[]> =>
  Object.fromEntries(
    Object.entries(errors.toRecord()).map(([field, entries]) => [
      field,
      entries.map((entry) => (typeof entry === "string" ? entry : entry.code)),
    ]),
  )
