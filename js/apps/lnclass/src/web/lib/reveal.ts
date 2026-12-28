import { type RefObject, useRef, useState } from "react"
import components from "#i18n/generated/shared/components.ts"
import { scope } from "#i18n/index.ts"

const t = scope(components, "components.reveal")
/** Une liste montre au plus trois lignes, puis « Voir plus » (UDR-0057 R3). */
export const REVEAL_LIMIT = 3

export type Reveal<E extends HTMLElement = HTMLElement> = {
  /** À poser sur la liste : le premier lien révélé y prend le focus. */
  ref: RefObject<E | null>
  /** Les attributs de la ligne `index` : `<li {...reveal.item(index)}>`. */
  item(index: number): { hidden: boolean }
  /** Le nombre de lignes encore cachées ; 0 : le bouton disparaît. */
  left: number
  more(): void
  /** « 2 lignes de plus affichées. », lu par les lecteurs d'écran. */
  message: string
}

/** Le contrôleur `reveal` : les lignes sont déjà là, cachées ; `step` 0 les montre toutes d'un coup. */
export function useReveal<E extends HTMLElement = HTMLUListElement>(total: number, { limit = REVEAL_LIMIT, step = 0 } = {}): Reveal<E> {
  const ref = useRef<E>(null)
  const [extra, setExtra] = useState(0)
  const [message, setMessage] = useState("")
  const shown = Math.min(total, limit + extra)
  const left = total - shown
  return {
    ref,
    item: (index) => ({ hidden: index >= shown }),
    left,
    message,
    more() {
      const count = step > 0 ? Math.min(step, left) : left
      const first = [...(ref.current?.children ?? [])].filter((child) => child instanceof HTMLElement && child.hidden)[0]
      setExtra(extra + count)
      setMessage((count === 1 ? t(".announce_one") : t(".announce_other")).replace("{count}", String(count)))
      // Le bouton disparaît sous le doigt : le focus va à la première ligne révélée, une fois affichée.
      if (count === left) requestAnimationFrame(() => first?.querySelector<HTMLElement>("a, button, summary")?.focus())
    },
  }
}
