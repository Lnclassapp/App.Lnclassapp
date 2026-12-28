import { randomInt } from "node:crypto"
import { drawSymbols, JoinCode, type Random } from "./join-code.ts"

const LENGTH = 8
const FORMAT = /^[a-hjkmnp-z2-9]{8}$/

/** Code d'invitation d'un élève : 8 symboles de l'alphabet des codes de classe, en minuscules. */
export const InviteCode = {
  ALPHABET: JoinCode.SYMBOLS,
  LENGTH,
  FORMAT,

  generate: ({ random = randomInt }: { random?: Random } = {}): string => drawSymbols(LENGTH, random),

  /** Saisie tolérante : « K7M 4Q2Z » → « k7m4q2z » ; vide → null. */
  normalize: (raw: string | null | undefined): string | null => (raw ?? "").replace(/[\t-\r ]+/g, "").toLowerCase() || null,
  isValid: (code: string | null | undefined): code is string => FORMAT.test(code ?? ""),
}
