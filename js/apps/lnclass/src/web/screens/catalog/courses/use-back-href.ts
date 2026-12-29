import { useEffect, useState } from "react"
import { backHref } from "#web/lib/back-href.ts"
import { useMaybeRouter } from "#web/lib/navigation-hooks.ts"

/** Le chemin de retour d'une page : la liste d'où l'on vient, avec sa recherche, si c'est `from` ; sinon `fallback`. */
export function useBackHref(fallback: string, from: string): string {
  const state = useMaybeRouter()?.state
  // Venu d'un autre écran de l'application, la page d'avant est encore l'adresse affichée ; sinon le navigateur la connaît.
  const [previous] = useState(() => {
    const [current, next] = [state?.resolvedLocation, state?.location]
    return current && next && current.pathname !== next.pathname ? current : null
  })
  const [href, setHref] = useState(() => (previous?.pathname === from ? `${from}${previous.searchStr}` : fallback))
  useEffect(() => {
    if (!previous) setHref(backHref(fallback, { from, referrer: document.referrer, origin: window.location.origin }))
  }, [previous, fallback, from])
  return href
}
