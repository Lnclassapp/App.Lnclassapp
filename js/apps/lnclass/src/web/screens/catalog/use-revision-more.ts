import { type RefObject, useLayoutEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"

type State = "plain" | "folded" | "expanded"
export type RevisionMore = {
  /** Le bloc qui entoure la fiche : ses éléments `data-rest` forment la suite. */
  root: RefObject<HTMLDivElement | null>
  button: RefObject<HTMLButtonElement | null>
  /** Faux avant la réponse de React, et sans JavaScript : tout se lit, sans « Voir plus ». */
  ready: boolean
  folded: boolean
  toggle(): void
}

const restOf = (root: HTMLElement | null): HTMLElement[] => [...(root?.querySelectorAll<HTMLElement>("[data-rest]") ?? [])]

/** L'élément de la suite que vise l'adresse ; `#fiche-de-revision` laisse la fiche repliée. */
function hashTarget(root: HTMLElement | null): HTMLElement | null {
  let id: string
  try {
    id = decodeURIComponent(window.location.hash.slice(1))
  } catch {
    // Une ancre mal encodée n'est l'adresse de rien.
    return null
  }
  const target = id ? document.getElementById(id) : null
  return target && restOf(root).some((element) => element.contains(target)) ? target : null
}

/** « Voir plus » / « Voir moins » : replie la suite de la fiche au démarrage et à chaque relecture de la page, puis la déplie sur place. */
export function useRevisionMore(revision: { cut: boolean }): RevisionMore {
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const opened = useRef(false)
  const [state, setState] = useState<State>("plain")

  useLayoutEffect(() => {
    if (!revision.cut) return
    // L'adresse ne déplie qu'à l'arrivée : une page relue revient repliée.
    const target = opened.current ? null : hashTarget(root.current)
    opened.current = true
    setState(target ? "expanded" : "folded")
    target?.scrollIntoView()
  }, [revision])

  const toggle = () => {
    if (state === "expanded") {
      flushSync(() => setState("folded"))
      document.getElementById("fiche-de-revision")?.scrollIntoView({ block: "start" })
      button.current?.focus()
      return
    }
    flushSync(() => setState("expanded"))
    // Le focus va au premier élément déplié : le lecteur d'écran lit la suite, le clavier y reprend.
    const first = restOf(root.current)[0]
    if (!first) return
    first.tabIndex = -1
    first.focus()
  }
  return { root, button, ready: state !== "plain", folded: state === "folded", toggle }
}
