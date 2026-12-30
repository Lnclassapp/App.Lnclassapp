export type FormValue = string | File | FormValue[] | { [key: string]: FormValue }

const keysOf = (name: string): string[] => {
  const [head = name, ...rest] = name.split("[")
  return [head, ...rest.map((part) => part.replace(/\]$/, ""))]
}

/** Les champs d'un formulaire en objet, avec les noms de Rails : `profile_name[first_name]`, `ids[]`, `rows[0][mark]`. `scope` retire le préfixe commun. */
export function formObject(entries: Iterable<[string, FormDataEntryValue]>, scope?: string | null): { [key: string]: FormValue } {
  const root: { [key: string]: FormValue } = {}
  for (const [name, value] of entries) {
    const keys = keysOf(name)
    if (scope && keys.length > 1 && keys[0] === scope) keys.shift()
    assign(root, keys, value)
  }
  return root
}

function assign(node: { [key: string]: FormValue }, [key = "", ...rest]: string[], value: string | File): void {
  if (key === "__proto__") return
  if (rest.length === 0) node[key] = value
  else if (rest[0] === "") {
    const list = Array.isArray(node[key]) ? (node[key] as FormValue[]) : []
    // Le champ caché vide de Rails dit « aucune case cochée » : il donne une liste vide, jamais [""].
    node[key] = value === "" ? list : [...list, value]
  } else {
    const child = node[key]
    const next = typeof child === "object" && !Array.isArray(child) && !(child instanceof File) ? child : {}
    node[key] = next
    assign(next, rest, value)
  }
}

const hasFile = (value: FormDataEntryValue): boolean => typeof value !== "string" && (value.size > 0 || value.name !== "")

/** Le corps d'un envoi : du JSON, ou un formulaire à fichiers dès qu'un fichier est choisi (mêmes noms, sans le préfixe). */
export function formBody(data: FormData, scope?: string | null): BodyInit {
  const entries = [...data.entries()]
  if (!entries.some(([, value]) => hasFile(value)))
    return JSON.stringify(
      formObject(
        entries.filter(([, value]) => typeof value === "string"),
        scope,
      ),
    )
  const body = new FormData()
  for (const [name, value] of entries)
    body.append(scope && name.startsWith(`${scope}[`) ? name.slice(scope.length + 1).replace("]", "") : name, value)
  return body
}
