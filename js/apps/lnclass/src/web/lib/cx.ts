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
