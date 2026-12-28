/** Un code d'erreur de Rails (« blank », « too_long »…), avec ses valeurs ({ code: "too_long", count: 50 }) quand le message en a. */
export type ErrorEntry = string | ({ readonly code: string } & Readonly<Record<string, string | number>>)
export type ErrorRecord = Readonly<Record<string, readonly ErrorEntry[]>>

/** L'équivalent d'ActiveModel::Errors pour une saisie : des codes, jamais des phrases. Le serveur les traduit. */
export class Errors {
  readonly #entries = new Map<string, ErrorEntry[]>()

  add(attribute: string, entry: ErrorEntry): void {
    const entries = this.#entries.get(attribute) ?? []
    entries.push(entry)
    this.#entries.set(attribute, entries)
  }

  has(attribute: string): boolean {
    return this.#entries.has(attribute)
  }

  get empty(): boolean {
    return this.#entries.size === 0
  }

  toRecord(): ErrorRecord {
    return Object.fromEntries([...this.#entries].map(([attribute, entries]) => [attribute, [...entries]]))
  }
}
