import { useEffect } from "react"
import { useRefresh, useVisit } from "#web/lib/navigation-hooks.ts"
import { noteServed, SAVED_AT_HEADER } from "#web/lib/served.ts"

const LAUNCH_SERVED = 'meta[name="lnclass-launch-served"]'
/** Posé par le programme d'arrière-plan : l'écran à ouvrir depuis cette page gardée. */
const NEXT_PARAM = "lnclass_next"

/** Une page gardée qui s'est ouverte sans réseau : au lancement de l'application elle se relit au serveur ; sinon elle mène à l'écran demandé. */
export function useLaunch(): void {
  const visit = useVisit()
  const refresh = useRefresh()
  useEffect(() => {
    const next = new URL(window.location.href).searchParams.get(NEXT_PARAM)
    if (next?.startsWith("/") && !next.startsWith("//")) void visit(next, { replace: true })
    else if (document.querySelector(LAUNCH_SERVED)) void relaunch(refresh)
  }, [visit, refresh])
}

/** La page gardée reste à l'écran pendant ce temps. Demander la page entière date l'ouverture et garde la fraîche pour la prochaine fois. */
async function relaunch(refresh: () => Promise<void>): Promise<void> {
  const url = new URL(window.location.href)
  url.searchParams.set("source", "app")
  let response: Response
  try {
    response = await fetch(url.href, { credentials: "same-origin", headers: { Accept: "text/html" } })
  } catch (error) {
    return console.warn("lancement : page non relue", error)
  }
  const saved = response.headers.get(SAVED_AT_HEADER)
  if (saved) return noteServed(saved)
  if (response.redirected) return window.location.replace(response.url)
  // Une panne, ou une application plus récente que la page gardée : le document entier repart du serveur.
  if (!response.ok || !isSameBuild(await response.text())) return window.location.reload()
  document.querySelector(LAUNCH_SERVED)?.remove()
  await refresh()
}

const scriptsOf = (html: string): string[] => html.match(/\/assets\/[\w.-]+\.js/g) ?? []
const isSameBuild = (html: string): boolean => {
  const loaded = new Set(scriptsOf(document.documentElement.outerHTML))
  return scriptsOf(html).every((path) => loaded.has(path))
}
