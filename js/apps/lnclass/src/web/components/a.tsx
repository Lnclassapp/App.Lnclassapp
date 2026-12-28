import { type ComponentProps, type MouseEvent, useRef } from "react"
import type { Method } from "#web/lib/api.ts"
import { useFrame } from "#web/lib/frame.ts"
import { isScreen, routerFor, useMaybeRouter, useVisit } from "#web/lib/navigation-hooks.ts"
import { useAction } from "#web/lib/use-action.ts"

export type AProps = Omit<ComponentProps<"a">, "href"> & {
  href: string
  /** `data-turbo-method` : le lien envoie une écriture au lieu d'ouvrir une page. */
  method?: Exclude<Method, "get"> | undefined
  /** `data-turbo-prefetch="false"` : rien n'est lu au survol. */
  preload?: boolean | undefined
  /** `data-turbo-frame="_top"` : quitte la fenêtre ou le panneau qui entoure le lien. */
  top?: boolean | undefined
  /** `data-turbo-action="replace"` : pas d'entrée de plus dans l'historique. */
  replace?: boolean | undefined
  /** Le lien ne change qu'une liste de la page : elle ne remonte pas en haut. */
  keepScroll?: boolean | undefined
}

/** `link_to` : un vrai lien, suivi sans recharger la page si l'adresse est un écran de l'application. */
export function A({ method, ...props }: AProps) {
  return method ? <ActionLink method={method} {...props} /> : <ScreenLink {...props} />
}

const isPlain = (event: MouseEvent<HTMLAnchorElement>): boolean =>
  !event.defaultPrevented &&
  event.button === 0 &&
  !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) &&
  !event.currentTarget.hasAttribute("download") &&
  ["", "_self"].includes(event.currentTarget.target)

const HOVER_DELAY = 100

function ScreenLink({ href, preload = true, top = false, replace = false, keepScroll = false, onClick, ...props }: Omit<AProps, "method">) {
  const router = useMaybeRouter()
  const frame = useFrame()
  const visit = useVisit()
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const known = () => !href.startsWith("#") && isScreen(router, href)

  const click = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event)
    if (!isPlain(event) || !known()) return
    event.preventDefault()
    // Une fenêtre de la page quittée ne reste pas ouverte sur la suivante.
    const dialog = frame?.keeps(href) && !top ? null : event.currentTarget.closest("dialog")
    void visit(href, { top, replace, keepScroll }).then(() => dialog?.close())
  }
  const prefetch = () => {
    if (!preload || !known()) return
    const target = routerFor(router, frame, href, top)
    timer.current = setTimeout(() => void target?.preloadRoute({ href } as never), HOVER_DELAY)
  }
  const cancel = () => clearTimeout(timer.current)
  return <a {...props} href={href} onClick={click} onPointerEnter={prefetch} onPointerLeave={cancel} />
}

function ActionLink({
  href,
  method,
  top,
  onClick,
  preload: _,
  replace: __,
  keepScroll: ___,
  ...props
}: AProps & { method: Exclude<Method, "get"> }) {
  const { run, pending } = useAction({ top })
  const click = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event)
    if (event.defaultPrevented) return
    event.preventDefault()
    void run(href, { method })
  }
  return <a {...props} href={href} aria-busy={pending || undefined} onClick={click} />
}
