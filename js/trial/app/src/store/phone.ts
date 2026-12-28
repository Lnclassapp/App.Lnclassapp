import { COPIES_SYNC, openChannel, type Signal } from "../lib/channel.ts"
import { askToPersist } from "../pwa/device.ts"

export type PhoneEvents = {
  /** Le navigateur dit que le réseau revient ou part. Un indice, jamais une condition pour envoyer. */
  onNetwork: (connected: boolean) => void
  onResume: () => void
  onSignal: (signal: Signal) => void
}

/** Ce que l'app demande au navigateur ; les tests en donnent un faux. */
export type Phone = {
  connected(): boolean
  visible(): boolean
  listen(events: PhoneEvents): void
  announce(signal: Signal): void
  /** Chrome réveille le service worker au retour du réseau, même app fermée. Ailleurs : rien, l'app réessaie quand elle est ouverte. */
  registerSync(): Promise<void>
  askToPersist(): Promise<void>
}

type SyncRegistration = ServiceWorkerRegistration & { sync: { register(tag: string): Promise<void> } }
export const hasSync = (registration: ServiceWorkerRegistration): registration is SyncRegistration => "sync" in registration

export function browserPhone(): Phone {
  let channel: ReturnType<typeof openChannel> | null = null
  return {
    connected: () => navigator.onLine,
    visible: () => document.visibilityState === "visible",
    listen({ onNetwork, onResume, onSignal }) {
      addEventListener("online", () => onNetwork(true))
      addEventListener("offline", () => onNetwork(false))
      document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && onResume())
      channel = openChannel(onSignal)
    },
    announce: (signal) => channel?.announce(signal),
    async registerSync() {
      const registration = await navigator.serviceWorker?.getRegistration()
      if (registration?.active && hasSync(registration)) await registration.sync.register(COPIES_SYNC)
    },
    askToPersist,
  }
}
