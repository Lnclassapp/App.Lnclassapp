import { randomInt } from "node:crypto"

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
const LENGTH = 12
const GROUP = 4
const WELL_FORMED = new RegExp(`^[${ALPHABET}]{${LENGTH}}$`)

/** Le code d'une carte : 12 signes tirés sur 31 (sans 0, O, 1, I, L), affichés XXXX-XXXX-XXXX (ADR-0126 §4.2). */
export const ActivationCode = {
  ALPHABET,
  LENGTH,
  GROUP,

  generate: (): string => Array.from({ length: LENGTH }, () => ALPHABET[randomInt(ALPHABET.length)]).join(""),

  /** Majuscules, sans espace ni tiret. */
  normalize: (raw: string | null): string => (raw ?? "").toUpperCase().replace(/[\t-\r -]/g, ""),

  format: (code: string | null): string => ((code ?? "").match(new RegExp(`.{1,${GROUP}}`, "gu")) ?? []).join("-"),

  /** Un code normalisé : évite une recherche en base pour une saisie qui ne peut pas exister. */
  isWellFormed: (code: string): boolean => WELL_FORMED.test(code),
}
