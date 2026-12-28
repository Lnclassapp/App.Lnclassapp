import { squish, strip } from "../../identity/validation.ts"

const PHONE_MASK = "[numéro]"
const CONTACT_MASK = "[contact]"
const MIN_NAME_PART = 3 // lettres : en dessous, un fragment masquerait des mots courants
// 0 suivi de 1, 5 ou 7, puis 8 chiffres (espaces ou points tolérés), précédé ou non de 225 / +225 / 00225.
const PHONE = /(?<!\d)(?:(?:\+|00)?225[\t-\r .]*)?0[157](?:[\t-\r .]?\d){8}(?!\d)/g

const length = (text: string): number => [...text].length

/** Le nom entier d'abord, puis chacune de ses parties assez longues ; les plus longs en premier. */
const fragments = (names: readonly (string | null)[]): string[] => {
  const wholes = names.map((name) => squish(name ?? "")).filter((name) => name !== "")
  const parts = wholes.flatMap((name) => name.split(" ")).filter((part) => length(part) >= MIN_NAME_PART)
  const unique = new Map<string, string>()
  for (const fragment of [...wholes, ...parts]) {
    const key = fragment.toLowerCase()
    if (!unique.has(key)) unique.set(key, fragment)
  }
  return [...unique.values()].sort((a, b) => length(b) - length(a))
}

const pattern = (fragment: string): RegExp => {
  const escaped = fragment.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&").replaceAll(" ", "[\\t-\\r ]+")
  return new RegExp(`(?<!\\p{Alphabetic})${escaped}(?!\\p{Alphabetic})`, "giu")
}

/**
 * Masque, avant l'envoi à un modèle de langage, les numéros ivoiriens et les noms des contacts d'une école. Les noms d'élèves ne
 * se filtrent pas : le formulaire d'échange en avertit.
 */
export const Redaction = {
  PHONE_MASK,
  CONTACT_MASK,
  MIN_NAME_PART,
  PHONE,

  /** null pour un texte vide. */
  call(text: string | null, { names = [] }: { names?: readonly (string | null)[] } = {}): string | null {
    const stripped = strip(text ?? "")
    if (stripped === "") return null
    return fragments(names).reduce(
      (masked, fragment) => masked.replace(pattern(fragment), CONTACT_MASK),
      stripped.replace(PHONE, PHONE_MASK),
    )
  },
}
