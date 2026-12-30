// Nombres exacts, comme BigDecimal : 0,1 + 0,2 vaut 0,3. BigInt() et non `10n ** x` : des outils de build le changent en Math.pow.
import { strip, stripEdges, toText } from "./text.ts"

export type Decimal = { int: bigint; scale: number }

const NUMBER = /^-?\d+(?:\.\d+)?$/
// Entre deux chiffres : espace, insécable et fine insécable (« 1 000 »).
const THOUSANDS = /(\d)[ \u00a0\u202f](?=\d)/g
const UNIT_FORBIDDEN = /[\d,.+\-\u2212]/

export function decimal(text: string): Decimal | null {
  if (!NUMBER.test(text)) return null

  const [whole = "", fraction = ""] = text.replace("-", "").split(".")
  const int = BigInt(whole + fraction)
  return { int: text.startsWith("-") ? -int : int, scale: fraction.length }
}

export function parseNumber(text: unknown): Decimal | null {
  return decimal(
    stripEdges(toText(text))
      .replace(/\u2212/g, "-")
      .replace(THOUSANDS, "$1")
      .replace(/,/g, "."),
  )
}

/** Le nombre que dit l'élève, unité de la question retirée. Une unité avec un chiffre ou un signe ne retire rien. */
export function readNumber(text: string, unit: string | null | undefined): Decimal | null {
  const given = stripEdges(text)
  const wanted = strip(toText(unit))
  if (wanted === "" || UNIT_FORBIDDEN.test(wanted) || !given.endsWith(wanted)) return parseNumber(text)

  return parseNumber(given.slice(0, given.length - wanted.length))
}

const rescale = (value: Decimal, scale: number): bigint => value.int * BigInt(`1${"0".repeat(scale - value.scale)}`)

export function withinTolerance(value: Decimal, wanted: Decimal, tolerance: Decimal): boolean {
  const scale = Math.max(value.scale, wanted.scale, tolerance.scale)
  const gap = rescale(value, scale) - rescale(wanted, scale)
  return (gap < BigInt(0) ? -gap : gap) <= rescale(tolerance, scale)
}
