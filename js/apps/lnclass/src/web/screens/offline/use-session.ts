import { useEffect } from "react"
import { beforeLogout } from "#web/lib/api.ts"
import { currentKey, purgeKey, rememberKey, runBeforePurge } from "./store.ts"

/** Ni l'envoi de la file, ni la purge, ni l'oubli ne retiennent la déconnexion plus longtemps : le reste finit seul, ou plus tard. */
const STEP_TIMEOUT_MS = 1_000

const report = (what: string) => (error: unknown) => console.error(`lnclass : ${what}`, error)

/** Donne la clé d'appareil au programme d'arrière-plan, purge celle d'avant, et vide tout avant que la déconnexion ne parte. */
export function useSession(): void {
  useEffect(() => {
    const key = currentKey()
    if (!key) return
    const container = "serviceWorker" in navigator ? navigator.serviceWorker : null
    const onControllerChange = () => container?.controller?.postMessage({ type: "lnclass:key", key })
    container?.addEventListener("controllerchange", onControllerChange)
    sendKey(container, key).catch(report("clé non envoyée au programme d'arrière-plan"))
    purgePrevious(key).catch(report("purge de l'ancienne clé incomplète"))
    beforeLogout(() => leave(container, key))
    return () => {
      container?.removeEventListener("controllerchange", onControllerChange)
      beforeLogout(null)
    }
  }, [])
}

async function sendKey(container: ServiceWorkerContainer | null, key: string): Promise<void> {
  const worker = container && ((await container.ready).active ?? container.controller)
  worker?.postMessage({ type: "lnclass:key", key })
}

/** Un autre compte sur ce téléphone : ce qui appartenait au précédent part, sauf sa file de copies non envoyées. */
async function purgePrevious(key: string): Promise<void> {
  const previous = rememberKey(key)
  if (previous && previous !== key) await purgeKey(previous, { keepQueue: true })
}

/** Rien de tout cela n'empêche la déconnexion : chaque échec est signalé, et le programme oublie la clé dans tous les cas. */
async function leave(container: ServiceWorkerContainer | null, key: string): Promise<void> {
  // File vide : rien à attendre. Si elle n'a pas pu partir à temps, ses copies restent, et partent à la prochaine connexion du compte.
  let keepQueue = false
  try {
    await withTimeout(runBeforePurge())
  } catch (error) {
    keepQueue = true
    report("copies non envoyées")(error)
  }
  await Promise.all([
    withTimeout(purgeKey(key, { keepQueue })).catch(report("purge de la clé incomplète")),
    forget(container, key).catch(report("clé non oubliée par le programme d'arrière-plan")),
  ])
}

async function forget(container: ServiceWorkerContainer | null, key: string): Promise<void> {
  const worker = container && (container.controller ?? (await withTimeout(container.ready)).active)
  worker?.postMessage({ type: "lnclass:forget", key })
}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  const timeout = new Promise<never>((_, reject) => {
    setTimeout(() => reject(new Error("délai dépassé")), STEP_TIMEOUT_MS)
  })
  return Promise.race([promise, timeout])
}
