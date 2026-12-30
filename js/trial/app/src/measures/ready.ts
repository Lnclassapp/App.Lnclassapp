import type { TraceEvent } from "@lnclass/trial-contract"
import { trace } from "../lib/trace.ts"
import { isStandalone } from "../pwa/device.ts"
import { isLaunchable, recordLaunch } from "./launches.ts"

type Screen = Extract<TraceEvent, { event: "ready" }>["screen"]

const openedAt = typeof location === "undefined" ? null : location.pathname
let wasHidden = typeof document !== "undefined" && document.visibilityState === "hidden"
if (typeof document !== "undefined")
  document.addEventListener("visibilitychange", () => {
    wasHidden = true
  })
let done = false

function navigation(): PerformanceNavigationTiming | undefined {
  const [entry] = performance.getEntriesByType("navigation")
  return entry instanceof PerformanceNavigationTiming ? entry : undefined
}

/** À appeler quand l'écran montre ses données. Une seule fois par lancement : la suite est de la navigation, pas un démarrage. */
export function markReady(screen: Screen, signedIn: boolean): void {
  if (done) return
  done = true
  // Deux images : la première est posée, la seconde prouve qu'elle est à l'écran et que l'app répond.
  requestAnimationFrame(() => requestAnimationFrame(() => note(screen, signedIn)))
}

function note(screen: Screen, signedIn: boolean): void {
  const ms = Math.round(performance.now())
  const from = navigation()
  const offline = !navigator.onLine
  const from_worker = (from?.workerStart ?? 0) > 0
  trace({ event: "ready", screen, signed_in: signedIn, offline, ms, from_worker })
  if (screen !== "home" || openedAt !== "/" || !isLaunchable(from, wasHidden)) return
  recordLaunch({ ms, offline, from_worker, at: new Date().toISOString(), standalone: isStandalone() }).catch((error: unknown) =>
    console.warn("démarrage non noté", error),
  )
}
