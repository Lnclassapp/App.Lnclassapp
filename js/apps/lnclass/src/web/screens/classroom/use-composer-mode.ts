import { type MouseEvent, type RefObject, useEffect, useRef, useState } from "react"

export type ComposerMode = {
  announcing: boolean
  /** Le menu « + » est ouvert. */
  open: boolean
  menu: RefObject<HTMLDetailsElement | null>
  button: RefObject<HTMLElement | null>
  field: RefObject<HTMLTextAreaElement | null>
  announce(event: MouseEvent): void
  cancel(event: MouseEvent): void
  /** À l'événement `toggle` du menu. */
  sync(): void
  /** Échap : ferme et rend le focus au « + ». */
  close(): void
}

/**
 * Le menu « + » et le mode annonce du champ d'envoi, sans relire la page. `model` : la page lue ; une nouvelle page remet
 * le mode que le serveur a choisi.
 */
export function useComposerMode(model: object, initial: boolean): ComposerMode {
  const [choice, setChoice] = useState({ model, announcing: initial })
  const announcing = choice.model === model ? choice.announcing : initial
  const [open, setOpen] = useState(false)
  const menu = useRef<HTMLDetailsElement>(null)
  const button = useRef<HTMLElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)

  // Le clic extérieur n'est écouté que menu ouvert.
  useEffect(() => {
    if (!open) return
    const outside = (event: Event) => {
      if (menu.current && event.target instanceof Node && !menu.current.contains(event.target)) menu.current.open = false
    }
    window.addEventListener("click", outside)
    return () => window.removeEventListener("click", outside)
  }, [open])

  const close = () => {
    if (!menu.current?.open) return
    menu.current.open = false
    button.current?.focus()
  }
  const choose = (event: MouseEvent, next: boolean) => {
    event.preventDefault()
    close()
    setChoice({ model, announcing: next })
    field.current?.focus()
  }
  return {
    announcing,
    open,
    menu,
    button,
    field,
    announce: (event) => choose(event, true),
    cancel: (event) => choose(event, false),
    sync: () => setOpen(menu.current?.open ?? false),
    close,
  }
}
