// L'installation du service worker et les mises à jour. Une nouvelle version attend : rien ne se recharge sans un geste de l'élève.
import { observable } from "../lib/observable.ts"
import type { WorkerMessage, WorkerVersion } from "./messages.ts"

const CHECK_EVERY_MS = 60 * 60 * 1000

/** Une version plus récente est prête sur le téléphone. Elle s'applique au bouton, ou au prochain lancement. */
export const updateReady = observable(false)

let registration: ServiceWorkerRegistration | null = null
let applying = false

const post = (worker: ServiceWorker, message: WorkerMessage, transfer: Transferable[] = []) => worker.postMessage(message, transfer)

export async function watchUpdates(): Promise<void> {
  const container = navigator.serviceWorker
  if (!container) return
  let controlled = container.controller !== null
  container.addEventListener("controllerchange", () => {
    if (applying) return location.reload()
    // Première installation : la page est déjà à jour. Sinon, un autre onglet a appliqué la mise à jour ; celle-ci finit ce qu'elle fait.
    if (controlled) updateReady.set(true)
    controlled = true
  })

  const found = await container.register("/sw.js", { updateViaCache: "none" })
  registration = found
  const check = () => {
    if (found.waiting && container.controller) updateReady.set(true)
  }
  check()
  found.addEventListener("updatefound", () => found.installing?.addEventListener("statechange", check))

  let checkedAt = Date.now()
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || Date.now() - checkedAt < CHECK_EVERY_MS) return
    checkedAt = Date.now()
    found.update().catch((error: unknown) => console.warn("mise à jour non vérifiée", error))
  })
}

export function applyUpdate(): void {
  const waiting = registration?.waiting
  if (!waiting) {
    location.reload()
    return
  }
  applying = true
  post(waiting, "skip-waiting")
}

/** La version du service worker qui sert cette page ; null s'il ne la sert pas (première visite). */
export function workerVersion(timeoutMs = 2_000): Promise<WorkerVersion | null> {
  const controller = navigator.serviceWorker?.controller
  if (!controller) return Promise.resolve(null)
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    const timer = setTimeout(() => resolve(null), timeoutMs)
    port1.onmessage = ({ data }: MessageEvent<unknown>) => {
      clearTimeout(timer)
      resolve(typeof data === "string" ? data : null)
    }
    post(controller, "version", [port2])
  })
}
