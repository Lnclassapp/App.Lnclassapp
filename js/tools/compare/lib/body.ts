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
  const [only, ...others] = Object.values(root)
  return isTree(only) && others.length === 0 ? only : root
}

type Tree = { [key: string]: unknown }
const isTree = (value: unknown): value is Tree => typeof value === "object" && value !== null && !Array.isArray(value)
