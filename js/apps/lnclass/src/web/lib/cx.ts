export type ClassValue = string | false | null | undefined | Readonly<Record<string, unknown>>

/** `class_names` de Rails : textes, valeurs vides ignorées, et `{ classe: condition }`. */
export function cx(...values: ClassValue[]): string {
  const names = values.flatMap((value) => {
    if (!value) return []
    if (typeof value === "string") return value.split(/\s+/).filter(Boolean)
    return Object.entries(value).flatMap(([name, on]) => (on ? name.split(/\s+/) : []))
  })
  return [...new Set(names)].join(" ")
}

/** Un identifiant comme `parameterize` de Rails : « Mon compte » → « mon-compte ». */
export const parameterize = (text: string): string =>
  text
    .replaceAll("œ", "oe")
    .replaceAll("Œ", "Oe")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9\-_]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()
