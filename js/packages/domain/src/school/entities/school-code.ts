import { randomInt } from "node:crypto"

/** Un entier au hasard de 0 à max exclu ; un test le fixe. */
export type RandomInt = (max: number) => number

const SYMBOLS = [..."abcdefghjklmnpqrstuvwxyz23456789"] as const
const LENGTH = 6
const FORMAT = /^[a-hj-np-z2-9]{6}$/
const SPACE = SYMBOLS.length ** LENGTH
const GROUP = 3

const generate = ({ random = randomInt }: { random?: RandomInt } = {}): string =>
  Array.from({ length: LENGTH }, () => SYMBOLS[random(SYMBOLS.length)]).join("")

/** « k7m4qz » → « K7M-4QZ ». */
function display(code: string): string
function display(code: string | null): string | null
function display(code: string | null): string | null {
  return code && `${code.slice(0, GROUP)}-${code.slice(GROUP)}`.toUpperCase()
}

/** Code d'établissement : 6 symboles parmi 32, sans i, o, 0 ni 1 (ADR-0057). */
export const SchoolCode = {
  SYMBOLS,
  LENGTH,
  FORMAT,
  SPACE,
  GROUP,
  generate,
  /** Tire `count` codes distincts, absents de `taken`, qu'il complète. */
  generateUnique({ count, taken, random = randomInt }: { count: number; taken: Set<string>; random?: RandomInt }): string[] {
    if (count > SPACE - taken.size) throw new RangeError("plus assez de codes d'établissement libres")
    return Array.from({ length: count }, () => {
      let code = generate({ random })
      while (taken.has(code)) code = generate({ random })
      taken.add(code)
      return code
    })
  },
  /** Saisie tolérante : « k7m 4QZ », « K7M-4QZ » → « k7m4qz ». */
  normalize: (raw: string | null): string => (raw ?? "").replace(/[ \t\r\n\f\v-]+/g, "").toLowerCase(),
  isValid: (code: string | null): boolean => FORMAT.test(code ?? ""),
  display,
}
