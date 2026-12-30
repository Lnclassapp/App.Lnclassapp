import { readFileSync, truncateSync, writeFileSync } from "node:fs"

const ISO = /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z/g

/** Les instants (millisecondes) d'un paramètre de requête : une date, ou l'écriture JSON d'une date, à toute profondeur. */
export function instantsIn(value: unknown): number[] {
  if (value instanceof Date) return [value.getTime()]
  if (typeof value === "string") return (value.match(ISO) ?? []).map((text) => Date.parse(text))
  if (Array.isArray(value)) return value.flatMap(instantsIn)
  if (value === null || typeof value !== "object" || ArrayBuffer.isView(value)) return []
  return Object.values(value).flatMap(instantsIn)
}

/** Les mesures de santé s'écrivent seules, à la minute : leurs lignes peuvent se relire plusieurs étapes après l'envoi. */
const ALONE = /\bhealth_samples\b/

/** Les lignes du carnet pour une requête : « ! » marque un instant à garder toute la course. */
export function noted(statement: string, instants: readonly number[]): string[] {
  return instants.map((instant) => (ALONE.test(statement) ? `!${instant}` : String(instant)))
}

/** Le carnet que record-instants.ts remplit : `take` rend les instants notés depuis la dernière fois, et ceux à garder. */
export function instantLog(file: string): { take(): number[] } {
  writeFileSync(file, "")
  const kept = new Set<number>()
  return {
    take() {
      const lines = readFileSync(file, "utf8").split("\n").filter(Boolean)
      truncateSync(file)
      for (const line of lines) if (line.startsWith("!")) kept.add(Number(line.slice(1)))
      return [...new Set([...kept, ...lines.filter((line) => !line.startsWith("!")).map(Number)])]
    },
  }
}
