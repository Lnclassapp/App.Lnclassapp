import { type MouseEvent, useEffect, useRef, useState } from "react"
import { openDialog } from "#web/lib/dialog.ts"
import { useMaybeRouter } from "#web/lib/navigation-hooks.ts"
import { STUDY_ROOMS_PATH } from "./study-room-helper.ts"
import { type HistoryStack, WindowTrail } from "./window-trail.ts"

const DESKTOP = "(min-width: 64rem)"
const KEPT = /^\/salle-de-revision\/((classe|privees|invite)\/[^/]+\/(seances|recre)(\/|$)|privees\/[^/]+$)/
const pathname = (href: string): string => new URL(href, "http://local").pathname

/** Les écrans d'une salle restent dans la fenêtre ; toute autre page prend l'écran entier. */
export const staysInWindow = (href: string): boolean => KEPT.test(pathname(href))

const isPlain = (event: MouseEvent): boolean => event.button === 0 && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)

const browser: HistoryStack = {
  get state() {
    return window.history.state
  },
  go: (delta) => window.history.go(delta),
  // Le routeur de la page écoute `history.pushState` : l'appel direct change l'adresse sans quitter la liste.
  push: (state, href) => History.prototype.pushState.call(window.history, state, "", href),
}

/**
 * Sur ordinateur, une salle s'ouvre dans une fenêtre par-dessus la liste : l'adresse suit la salle, « Retour » et la
 * fermeture ramènent à la liste.
 */
export function useStudyRoomWindow(id: string) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [opened, setOpened] = useState<{ href: string; key: number } | null>(null)
  const [trail] = useState(() => new WindowTrail(browser))
  const router = useMaybeRouter()

  useEffect(() => {
    const popped = () => trail.returned() && dialog.current?.close()
    window.addEventListener("popstate", popped)
    // Un retour dans une entrée de la fenêtre : le routeur le refuse et recule lui-même jusqu'à la liste.
    const unblock = router?.history.block({
      blockerFn: ({ action, nextLocation }: { action: string; nextLocation: { state: unknown } }) =>
        !["PUSH", "REPLACE"].includes(action) && trail.holds(nextLocation.state),
      enableBeforeUnload: false,
    })
    return () => {
      window.removeEventListener("popstate", popped)
      unblock?.()
      trail.forget()
    }
  }, [router, trail])

  return {
    dialog,
    opened,
    /** Sur ordinateur, le clic ouvre la fenêtre ; sinon le lien suit son chemin. */
    open(event: MouseEvent, href: string) {
      if (!isPlain(event) || !window.matchMedia(DESKTOP).matches) return
      event.preventDefault()
      setOpened((before) => ({ href, key: (before?.key ?? 0) + 1 }))
    },
    /** La fenêtre s'ouvre une fois son écran arrivé, nommée par le titre de l'écran. */
    loaded(href: string) {
      const element = dialog.current
      if (!element) return
      trail.visited(href)
      const title = element.querySelector("h1")?.textContent.trim()
      if (title) element.setAttribute("aria-label", title)
      if (!element.open) openDialog(id)
    },
    /** Un lien vers la liste : elle est déjà dessous. */
    follow(event: MouseEvent) {
      const link = event.target instanceof Element ? event.target.closest("a") : null
      if (!link || !isPlain(event) || link.pathname !== STUDY_ROOMS_PATH) return
      event.preventDefault()
      dialog.current?.close()
    },
    closed() {
      trail.rewind()
      setOpened(null)
    },
    /** Une autre page prend l'écran entier : ses entrées s'ajoutent à la suite. */
    leave() {
      trail.forget()
      dialog.current?.close()
      setOpened(null)
    },
  }
}
