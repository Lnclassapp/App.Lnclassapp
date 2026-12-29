import { useEffect } from "react"
import { beforeLogout } from "#web/lib/api.ts"
import { currentKey, purgeKey, rememberKey, runBeforePurge } from "./store.ts"

/** L'envoi de la file ne retient jamais la déconnexion plus longtemps. */
const BEFORE_PURGE_TIMEOUT_MS = 10_000
const FORGET_TIMEOUT_MS = 1_000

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
  // Si la file n'a pas pu partir, ses copies restent : mieux vaut un reste sur le téléphone qu'une copie perdue.
  let keepQueue = false
  try {
    await withTimeout(runBeforePurge(), BEFORE_PURGE_TIMEOUT_MS)
  } catch (error) {
    keepQueue = true
    report("file de copies non envoyée avant la déconnexion")(error)
  }
  await purgeKey(key, { keepQueue }).catch(report("purge à la déconnexion incomplète"))
  await forget(container, key).catch(report("oubli de la clé non transmis au programme d'arrière-plan"))
}

async function forget(container: ServiceWorkerContainer | null, key: string): Promise<void> {
  const worker = container && (container.controller ?? (await withTimeout(container.ready, FORGET_TIMEOUT_MS)).active)
  worker?.postMessage({ type: "lnclass:forget", key })
}

function withTimeout<T>(promise: Promise<T>, delay: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("délai dépassé")), delay)
  })
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer))
}
