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

/** Le carnet que record-instants.ts remplit : `take` rend les instants notés depuis la dernière fois, une fois chacun. */
export function instantLog(file: string): { take(): number[] } {
  writeFileSync(file, "")
  return {
    take() {
      const lines = new Set(readFileSync(file, "utf8").split("\n").filter(Boolean))
      truncateSync(file)
      return [...lines].map(Number)
    },
  }
}
