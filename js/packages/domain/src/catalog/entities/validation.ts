import { Errors } from "../../shared/errors.ts"
import { charLength, isBlank } from "./ruby-text.ts"

/** Les validations d'ActiveModel dont le catalogue se sert, avec les mêmes codes. */
export class Validation {
  readonly errors = new Errors()

  text(attribute: string, value: string | null, max: number): this {
    this.present(attribute, value)
    return this.atMost(attribute, value, max)
  }

  present(attribute: string, value: string | number | null): this {
    if (value === null || (typeof value === "string" && isBlank(value))) this.errors.add(attribute, "blank")
    return this
  }

  atMost(attribute: string, value: string | null, max: number): this {
    if (value !== null && charLength(value) > max) this.errors.add(attribute, { code: "too_long", count: max })
    return this
  }

  included(attribute: string, value: string | null, allowed: readonly string[]): this {
    if (value === null || !allowed.includes(value)) this.errors.add(attribute, "inclusion")
    return this
  }

  /** numericality only_integer, puis une comparaison. */
  integer(attribute: string, value: string | number | null, code: keyof typeof COMPARISONS, count: number): this {
    const text = value === null ? "" : String(value)
    if (!NUMBER.test(text)) this.errors.add(attribute, "not_a_number")
    else if (!/^[+-]?\d+$/.test(text)) this.errors.add(attribute, "not_an_integer")
    else if (!COMPARISONS[code](Number(text), count)) this.errors.add(attribute, { code, count })
    return this
  }
}

// Ce que Kernel.Float lit : « 1.5 », « .5 », « 1e3 », « 1_000 », espaces des bords.
const NUMBER = /^[\t-\r ]*[+-]?(?:\d+(?:_\d+)*(?:\.\d+(?:_\d+)*)?|\.\d+(?:_\d+)*)(?:[eE][+-]?\d+(?:_\d+)*)?[\t-\r ]*$/
const COMPARISONS = {
  greater_than: (value: number, count: number) => value > count,
  greater_than_or_equal_to: (value: number, count: number) => value >= count,
  less_than_or_equal_to: (value: number, count: number) => value <= count,
}

export const saved = <Value>(value: Value | null): Value => {
  if (value === null) throw new Error("l'élément n'est pas encore enregistré")
  return value
}
