import { type AnyRouter, useRouter } from "@tanstack/react-router"
import { useCallback } from "react"
import { isExternal } from "./api.ts"
import { type FrameState, useFrame } from "./frame.ts"
import { markShellStale } from "./shell-context.tsx"

/** Absent d'un composant rendu seul (test, aperçu) : les liens restent alors de simples liens. */
export const useMaybeRouter = (): AnyRouter | undefined => useRouter({ warn: false }) as AnyRouter | undefined

/** Vrai si l'adresse est un écran de l'application ; sinon le navigateur y va lui-même (fichier, autre site). */
export const isScreen = (router: AnyRouter | undefined, href: string): router is AnyRouter =>
  router !== undefined && !isExternal(href) && router.getMatchedRoutes(new URL(href, "http://local").pathname)[2] !== undefined

/** Mène à une adresse : dans l'application si elle la connaît, sinon par le navigateur. */
export async function visit(
  router: AnyRouter | undefined,
  href: string,
  { replace = false, keepScroll = false, written = false } = {},
): Promise<void> {
  if (isScreen(router, href)) {
    const before = router.state.location
    await router.navigate({ href, replace, resetScroll: !keepScroll })
    const { pathname, searchStr, hash } = router.state.location
    // Le routeur ne relit pas une page dont seule l'ancre change ; après une écriture, il le faut.
    if (written && pathname === before.pathname && searchStr === before.searchStr && hash !== before.hash) await router.invalidate()
  } else if (replace) window.location.replace(href)
  else window.location.assign(href)
}

export type VisitOptions = {
  replace?: boolean
  /** `data-turbo-frame="_top"` : quitte le cadre même s'il garde cette adresse. */
  top?: boolean
  /** Un filtre, une page de liste : l'écran ne remonte pas en haut, comme un cadre Turbo. */
  keepScroll?: boolean
  /** La visite suit une écriture : la page est toujours relue. */
  written?: boolean
}

/** Le routeur qui affiche cette adresse : celui du cadre s'il la garde, sinon celui de la page. */
export const routerFor = (router: AnyRouter | undefined, frame: FrameState | null, href: string, top = false): AnyRouter | undefined =>
  frame && (top || !frame.keeps(href)) ? frame.outer : router

/** `visit("/students")` depuis un composant ; dans un cadre, quitte le cadre sauf si celui-ci garde l'adresse. */
export function useVisit(): (href: string, options?: VisitOptions) => Promise<void> {
  const router = useMaybeRouter()
  const frame = useFrame()
  return useCallback(
    (href, { top = false, replace = false, keepScroll = false, written = false } = {}) => {
      const target = routerFor(router, frame, href, top)
      if (frame && target === frame.outer) frame.close()
      return visit(target, href, { replace, keepScroll, written })
    },
    [router, frame],
  )
}

/** Relit la page affichée, et la page en dessous d'une fenêtre, comme `turbo_stream.refresh` ; `frameClosed` : la fenêtre est fermée, son écran ne se relit pas. */
export function useRefresh(): (options?: { frameClosed?: boolean }) => Promise<void> {
  const router = useMaybeRouter()
  const frame = useFrame()
  return useCallback(
    async ({ frameClosed = false } = {}) => {
      markShellStale()
      await Promise.all([frame && frameClosed ? null : router?.invalidate(), frame?.outer.invalidate()])
    },
    [router, frame],
  )
}
