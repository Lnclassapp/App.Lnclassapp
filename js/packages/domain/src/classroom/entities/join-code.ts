import { randomInt } from "node:crypto"

/** 6 symboles parmi 31 : ni i, l, o, 0 ou 1. */
const SYMBOLS = [..."abcdefghjkmnpqrstuvwxyz23456789"] as const
const LENGTH = 6
const FORMAT = /^[a-hjkmnp-z2-9]{6}$/
const GROUP = 3
/** ADR-0109 §4.2 : essais en cas de collision avant d'abandonner. */
const ATTEMPTS = 5

/** Tire un entier de 0 à max - 1. */
export type Random = (max: number) => number

/** Aucun code libre trouvé : l'appelant décide (réessayer l'écriture, remonter l'erreur). */
export class JoinCodeExhausted extends Error {
  constructor(attempts: number) {
    super(`aucun code de classe libre en ${attempts} essais`)
  }
}

export const drawSymbols = (length: number, random: Random): string =>
  Array.from({ length }, () => SYMBOLS[random(SYMBOLS.length)]).join("")

/** Code de classe, stocké en minuscules, affiché « K7M 4Q2 », saisi sans égard à la casse (ADR-0109 §4). */
export const JoinCode = {
  SYMBOLS,
  LENGTH,
  FORMAT,
  SPACE: SYMBOLS.length ** LENGTH,
  GROUP,
  ATTEMPTS,

  generate: ({ random = randomInt }: { random?: Random } = {}): string => drawSymbols(LENGTH, random),

  /** Tire des codes jusqu'à ce que isTaken dise non ; `attempts` essais au plus, puis JoinCodeExhausted. */
  async generateFree(
    isTaken: (code: string) => Promise<boolean>,
    { random = randomInt, attempts = ATTEMPTS }: { random?: Random; attempts?: number } = {},
  ): Promise<string> {
    for (let attempt = 0; attempt < attempts; attempt++) {
      const code = JoinCode.generate({ random })
      if (!(await isTaken(code))) return code
    }
    throw new JoinCodeExhausted(attempts)
  },

  /** Saisie tolérante : « k7m 4Q2 », « K7M-4Q2 » → « k7m4q2 ». */
  normalize: (raw: string | null | undefined): string => (raw ?? "").replace(/[\t-\r -]+/g, "").toLowerCase(),
  isValid: (code: string | null | undefined): code is string => FORMAT.test(code ?? ""),

  display: (code: string | null): string | null => (code === null ? null : `${code.slice(0, GROUP)} ${code.slice(GROUP)}`.toUpperCase()),
}
