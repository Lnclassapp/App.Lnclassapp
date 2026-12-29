export type HistoryStack = { readonly state: unknown; go(delta: number): void; push(state: object, href: string): void }

/** Le rang d'une entrée, tenu par le routeur de la page. */
const INDEX = "__TSR_index"
const indexOf = (state: unknown): number => {
  const index = typeof state === "object" && state !== null ? (state as Record<string, unknown>)[INDEX] : undefined
  return typeof index === "number" ? index : 0
}

/** Les entrées d'historique qu'une fenêtre ajoute au-dessus de sa page (`base`). */
export class WindowTrail {
  #base: number | null = null
  #last: string | null = null
  readonly #history: HistoryStack
  constructor(history: HistoryStack) {
    this.#history = history
  }

  /** Un écran s'affiche dans la fenêtre : une entrée de plus, sauf s'il est relu. */
  visited(href: string): void {
    if (href === this.#last) return
    const index = indexOf(this.#history.state)
    this.#base ??= index
    this.#last = href
    const key = crypto.randomUUID()
    this.#history.push({ [INDEX]: index + 1, key, __TSR_key: key }, href)
  }

  holds(state: unknown): boolean {
    return this.#base !== null && indexOf(state) > this.#base
  }

  /** « Retour » du navigateur : vrai s'il est arrivé à la page de dessous, la fenêtre n'a alors plus lieu d'être. */
  returned(): boolean {
    if (this.#base === null || this.holds(this.#history.state)) return false
    this.forget()
    return true
  }

  /** La fenêtre se ferme : retour à la page de dessous, quel que soit le nombre d'écrans vus. */
  rewind(): void {
    const steps = this.#base === null ? 0 : indexOf(this.#history.state) - this.#base
    this.forget()
    if (steps > 0) this.#history.go(-steps)
  }

  forget(): void {
    this.#base = null
    this.#last = null
  }
}
