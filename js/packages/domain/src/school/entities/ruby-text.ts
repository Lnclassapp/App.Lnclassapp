import { isBlank, transliterate } from "../../shared/natural-key.ts"

export { charLength, squish } from "../../shared/natural-key.ts"

/** Object#presence d'un texte : vide ou fait d'espaces, il vaut null. */
export const presence = (text: string | null): string | null => (isBlank(text) ? null : text)

/** Ordre de String#<=> : octet par octet. */
export const compareText = (a: string, b: string): number => Buffer.compare(Buffer.from(a), Buffer.from(b))

/** String#parameterize : « Bouaké 1 » → « bouake-1 ». */
export const parameterize = (text: string): string =>
  transliterate(text)
    .replace(/[^a-z0-9\-_]+/gi, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()
