import type { Errors } from "../shared/errors.ts"
import { isBlank } from "../shared/natural-key.ts"

/** Un attribut :integer d'ActiveModel : « 60 élèves » vaut 60, « douze » vaut 0, vide vaut null. */
export function castInteger(value: string | number | null): number | null {
  if (typeof value === "number") return Math.trunc(value)
  if (value === null || isBlank(value)) return null

  const digits = /^[\t-\r ]*([+-]?\d+(?:_\d+)*)/.exec(value)?.[1]
  return digits === undefined ? 0 : Number(digits.replaceAll("_", "")) + 0
}

/** numericality: { only_integer: true, in: min..max } */
export function validateIntegerIn(errors: Errors, attribute: string, value: number | null, min: number, max: number): void {
  if (value === null || Number.isNaN(value)) errors.add(attribute, "not_a_number")
  else if (!Number.isInteger(value)) errors.add(attribute, "not_an_integer")
  else if (value < min || value > max) errors.add(attribute, { code: "in", count: `${min}..${max}` })
}
