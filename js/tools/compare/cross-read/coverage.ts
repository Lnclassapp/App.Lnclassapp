import type { Written } from "../lib/databases.ts"

/** Ce que la relecture doit avoir vu, et ce qu'on admet de ne pas voir, avec la raison. */
type Expected = {
  /** Les tables où le code de Node insère. */
  inserted: readonly string[]
  /** « table.colonne » : chiffrée, ou en JSON. */
  sensitive: readonly string[]
  notInserted: Readonly<Record<string, string>>
  notWritten: Readonly<Record<string, string>>
}

/** Ce que Node a vraiment écrit, par table et par colonne : une ligne de la graine seulement modifiée ne prouve pas une insertion. */
export class Coverage {
  readonly #inserted = new Set<string>()
  readonly #columns = new Set<string>()

  add(table: string, { inserted, columns }: Pick<Written, "inserted" | "columns">): void {
    if (inserted > 0) this.#inserted.add(table)
    for (const column of columns) this.#columns.add(`${table}.${column}`)
  }

  /** Les manques qui font échouer ; une exception devenue inutile en est un aussi. */
  gaps({ inserted, sensitive, notInserted, notWritten }: Expected): string[] {
    const stale = (names: string[], expected: readonly string[], seen: Set<string>): string[] =>
      names.filter((name) => seen.has(name) || !expected.includes(name))
    return [
      ...inserted
        .filter((table) => !this.#inserted.has(table) && !(table in notInserted))
        .map((table) => `${table} : aucune ligne insérée par Node`),
      ...sensitive
        .filter((column) => !this.#columns.has(column) && !(column in notWritten))
        .map((column) => `${column} : jamais écrite par Node`),
      ...stale(Object.keys(notInserted), inserted, this.#inserted).map((name) => `${name} : exception inutile dans NOT_INSERTED`),
      ...stale(Object.keys(notWritten), sensitive, this.#columns).map((name) => `${name} : exception inutile dans NOT_WRITTEN`),
    ]
  }

  /** Parmi ces colonnes (« table.colonne »), celles que Node n'a jamais remplies. */
  unwritten(columns: readonly string[]): string[] {
    return columns.filter((column) => !this.#columns.has(column))
  }
}
