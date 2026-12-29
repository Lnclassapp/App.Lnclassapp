import { type ReactNode, useContext, useMemo, useRef } from "react"
import { ModalContext } from "#web/lib/modal-context.ts"

type CreationHomeProps<T> = {
  /** La page de ce qui vient d'être créé, d'après la réponse. */
  homeOf(created: T): string
  children(onSuccess: (created: T) => void): ReactNode
}

/** Une création dans une fenêtre ouverte seule : comme Rails, elle mène à la page créée, dont l'adresse vient avec la réponse. */
export function CreationHome<T>({ homeOf, children }: CreationHomeProps<T>) {
  const modal = useContext(ModalContext)
  const created = useRef<string | null>(null)
  const context = useMemo(
    () =>
      modal && {
        ...modal,
        // Par-dessus une page, la fenêtre n'a pas de retour : la page dessous se relit.
        get home() {
          return modal.home === undefined ? undefined : (created.current ?? modal.home)
        },
      },
    [modal],
  )
  const remember = (data: T) => {
    created.current = homeOf(data)
  }
  return <ModalContext value={context}>{children(remember)}</ModalContext>
}
