import { type AnyRouter, createMemoryHistory, createRouter, type HistoryLocation, RouterProvider } from "@tanstack/react-router"
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import { screenErrorStatus } from "#web/lib/api.ts"
import { FrameContext, type FrameState, useFrame } from "#web/lib/frame.ts"
import { ModalContext } from "#web/lib/modal-context.ts"
import { useMaybeRouter, visit } from "#web/lib/navigation-hooks.ts"
import { showHeldFlash } from "#web/lib/toasts.ts"
import { A, type AProps } from "./a.tsx"

export type FrameProps = {
  /** L'écran à afficher par-dessus la page. */
  src: string
  onClose: () => void
  /** Les autres adresses qui restent dans le cadre ; une redirection ailleurs ouvre la page entière. */
  keeps?: (href: string) => boolean
  /** L'écran n'a pas pu se charger ; par défaut, la page entière s'ouvre à cette adresse et dit pourquoi. */
  onMissing?: (status: number) => void
  onOffline?: () => void
  /** À chaque écran affiché dans le cadre, avec son adresse. */
  onLoad?: (href: string) => void
}

/**
 * Un écran de l'application affiché dans une page (`turbo_frame_tag … src:`) : les mêmes adresses, chargeurs et écrans,
 * avec un routeur à part ; l'adresse de la page ne change pas.
 */
export function Frame({ src, onClose, keeps, onMissing, onOffline, onLoad }: FrameProps) {
  const outer = useMaybeRouter()
  const latest = useRef({ onClose, keeps, onMissing, onOffline, onLoad })
  latest.current = { onClose, keeps, onMissing, onOffline, onLoad }
  const [inner] = useState(() => outer && frameRouter(outer, src))
  const allowed = useRef(new Set([src]))

  const state = useMemo<FrameState | null>(() => {
    if (!outer || !inner) return null
    const keepsHref = (href: string) => allowed.current.has(href) || (latest.current.keeps?.(href) ?? false)
    return {
      outer,
      close: () => latest.current.onClose(),
      keeps: keepsHref,
      go(href) {
        allowed.current.add(href)
        void inner.navigate({ href })
      },
      onOffline: () => latest.current.onOffline?.(),
      opener: { current: null },
    }
  }, [outer, inner])

  useEffect(() => {
    if (!state || !inner) return
    const leave = (href: string) => {
      state.close()
      void visit(state.outer, href)
    }
    // Le serveur a répondu par une redirection hors du cadre (connexion expirée, droits) : la page entière la suit.
    const moves = inner.history.subscribe(({ location }: { location: HistoryLocation }) => {
      const kept = state.keeps(location.href)
      showHeldFlash(location.state.flash, !kept)
      if (!kept) leave(location.href)
    })
    const loads = inner.subscribe("onRendered", () => {
      const failed = inner.state.matches.find((match) => match.status === "error")
      if (!failed) return latest.current.onLoad?.(inner.state.location.href)
      const status = screenErrorStatus(failed.error)
      if (latest.current.onMissing) latest.current.onMissing(status)
      else if (status === 0) state.onOffline?.()
      else leave(inner.state.location.href)
    })
    return () => {
      moves()
      loads()
    }
  }, [state, inner])

  if (!state || !inner) return null
  return (
    <FrameContext value={state}>
      <ModalContext value={null}>
        <RouterProvider router={inner} />
      </ModalContext>
    </FrameContext>
  )
}

function frameRouter(outer: AnyRouter, src: string): AnyRouter {
  const inner = createRouter({
    ...outer.options,
    history: createMemoryHistory({ initialEntries: [src] }),
    context: { frame: true },
    scrollRestoration: false,
    defaultPendingComponent: undefined,
    defaultErrorComponent: () => null,
  } as never) as AnyRouter
  // `false` coupe la mémoire du défilement, pas le retour en haut à chaque écran : la page du dessous ne doit pas bouger.
  inner.update({ ...inner.options, scrollRestoration: () => false })
  return inner
}

const OpenModal = createContext<((href: string) => void) | null>(null)

/** Le `turbo_frame_tag "modal"` de la page : un seul écran ouvert à la fois. Posé par la racine. */
export function ModalHost({ children }: { children: ReactNode }) {
  const [opened, setOpened] = useState<{ href: string; key: number } | null>(null)
  const open = useCallback((href: string) => setOpened((before) => ({ href, key: (before?.key ?? 0) + 1 })), [])
  const close = useCallback((key: number) => setOpened((current) => (current?.key === key ? null : current)), [])
  return (
    <OpenModal value={open}>
      {opened && <Frame key={opened.key} src={opened.href} onClose={() => close(opened.key)} />}
      {children}
    </OpenModal>
  )
}

/** Ouvre une adresse en fenêtre depuis un gestionnaire d'événement ; dans une fenêtre, remplace son contenu. */
export function useOpenModal(): (href: string) => void {
  const open = useContext(OpenModal)
  const frame = useFrame()
  const router = useMaybeRouter()
  return useCallback(
    (href) => {
      if (frame) frame.go(href)
      else if (open) open(href)
      else void visit(router, href)
    },
    [open, frame, router],
  )
}

/** `data-turbo-frame="modal"` : l'adresse s'ouvre en fenêtre par-dessus la page ; seule, ou sans JavaScript, c'est une page. */
export function ModalLink({ onClick, ...props }: Omit<AProps, "method" | "top" | "replace">) {
  const openModal = useOpenModal()
  return (
    <A
      {...props}
      onClick={(event) => {
        onClick?.(event)
        if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        openModal(props.href)
      }}
    />
  )
}
