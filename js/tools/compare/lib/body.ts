import { ANSWER_GROUPS, OWN_ORIGIN } from "./content.ts"
import { isObject, type Json, valueDifferences } from "./effects.ts"

/** « session[contact] » et « copy[answers][7][display_order][] » → l'objet que l'API Node lit : le préfixe du modèle Rails tombe. */
export function jsonBody(form: Readonly<Record<string, string | readonly string[]>>): unknown {
  const root: Tree = {}
  for (const [name, value] of Object.entries(form)) {
    const keys = [...name.matchAll(/[^[\]]+/g)].map(([key]) => key)
    const last = keys.pop()
    if (last === undefined) continue
    let at = root
    for (const key of keys) {
      const next = at[key] ?? {}
      if (!isTree(next)) throw new Error(`${name} : « ${key} » est déjà un champ`)
      at[key] = next
      at = next
    }
    at[last] = name.endsWith("[]") ? [value].flat() : value
  }
  const [[name, only] = [], ...others] = Object.entries(root)
  return name !== undefined && !ANSWER_GROUPS.has(name) && isTree(only) && others.length === 0 ? only : root
}

/** Rien que le client lise : Node ne donne jamais l'id interne ; les erreurs et le flash se comparent déjà comme messages. */
const isUnread = ([key, value]: [string, Json]): boolean =>
  key === "errors" || key === "flash" || (key === "id" && typeof value === "number")
/** Une valeur signée par l'application : sa clé, son heure ou l'id qu'elle porte la font changer. */
const SIGNED = /[\w=%+-]{20,}--[0-9a-f]{40,64}/g

/** Un corps JSON sans ce qui change d'une application à l'autre : l'origine de ses adresses et ses valeurs signées. */
export const readBody = (json: string): Json => JSON.parse(json.replace(OWN_ORIGIN, "").replace(SIGNED, "‹signé›")) as Json

/** Chaque champ que Rails envoie doit être chez Node, avec la même valeur. Ce que Node donne en plus ne compte pas. */
export function bodyDifferences(left: Json, right: Json, names: readonly [string, string], where = "corps", name = ""): string[] {
  if (Array.isArray(left) && Array.isArray(right) && left.length === right.length)
    return left.flatMap((value, index) => bodyDifferences(value, right[index] ?? null, names, `${where}[${index}]`, name))
  if (!isObject(left) || (!isObject(right) && right !== null)) return valueDifferences(where, name, left, right, names)
  return Object.entries(left)
    .filter((entry) => !isUnread(entry))
    .flatMap(([key, value]) => {
      const other = right?.[key]
      return other === undefined
        ? [`${where}.${key} : absent de ${names[1]}`]
        : bodyDifferences(value, other, names, `${where}.${key}`, key)
    })
}

type Tree = { [key: string]: unknown }
const isTree = (value: unknown): value is Tree => typeof value === "object" && value !== null && !Array.isArray(value)
