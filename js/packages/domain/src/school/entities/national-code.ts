import { presence } from "../../shared/natural-key.ts"

const LENGTH = 6
const FORMAT = /^\d{6}$/

/** Code national d'un établissement : public, imprimé avec les résultats du BEPC (ADR-0063). */
export const NationalCode = {
  LENGTH,
  FORMAT,
  /** « 012 345 », « 012-345 » → « 012345 » ; un entier de l'import garde ses zéros (12345 → « 012345 ») ; vide → null. */
  normalize(raw: unknown): string | null {
    if (typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw < 10 ** LENGTH) return String(raw).padStart(LENGTH, "0")
    const text = typeof raw === "string" ? raw : raw === null || raw === undefined ? "" : JSON.stringify(raw)
    return presence(text.replace(/[ \t\r\n\f\v-]+/g, ""))
  },
  isValid: (code: string | null): boolean => FORMAT.test(code ?? ""),
}
