import type { Json } from "./json.ts"

/**
 * canonical(value).to_json d'OfflinePackQuery : clés triées à tous les niveaux, « < », « > » et « & » échappés.
 * L'empreinte du paquet hors ligne en dépend. Un décimal de Rails doit arriver en texte ("0.5", jamais 0.5000).
 */
export const railsJson = (value: Json): string => {
  if (Array.isArray(value)) return `[${value.map(railsJson).join(",")}]`
  if (typeof value === "object" && value !== null) {
    // Assemblé à la main : un objet JS remettrait les clés « 9 » et « 10 » dans l'ordre des nombres.
    const entries = Object.entries(value).sort(([a], [b]) => Buffer.compare(Buffer.from(a), Buffer.from(b)))
    return `{${entries.map(([key, item]) => `${text(key)}:${railsJson(item)}`).join(",")}}`
  }
  if (typeof value === "number") return number(value)
  return typeof value === "string" ? text(value) : String(value)
}

const text = (value: string): string => JSON.stringify(value).replace(/[<>&]/g, (char) => `\\u00${char.charCodeAt(0).toString(16)}`)

/** Hors de ces bornes, Ruby et JavaScript n'écrivent pas le nombre pareil : l'empreinte serait fausse sans rien dire. */
const number = (value: number): string => {
  const size = Math.abs(value)
  const same = Number.isInteger(value) ? Number.isSafeInteger(value) && !Object.is(value, -0) : size >= 1e-4 && size < 1e15
  if (!same) throw new RangeError("nombre à passer en texte")
  return String(value)
}
