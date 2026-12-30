import { useEffect } from "react"
import { registerBeforePurge } from "./store.ts"
import { flush } from "./sync.ts"

/** Envoie la file ; un échec se dit dans la console, les copies attendent l'envoi suivant. */
export const send = (): Promise<void> =>
  flush().then(
    ({ error }) => {
      if (error) console.warn("Envoi des copies hors ligne impossible", error)
    },
    (error: unknown) => console.error("Envoi des copies hors ligne", error),
  )

/** La déconnexion attend l'envoi ; il la bloque si des copies restent : mieux vaut rester connecté que perdre une copie. */
async function sendAll(): Promise<void> {
  const { error, pending } = await flush()
  if (error || pending > 0) throw new Error(`Copies hors ligne non envoyées (${error ?? `${pending} en attente`})`)
}

/** Envoie la file des copies à l'ouverture de la page, au retour du réseau et avant la déconnexion. */
export function useSync(): void {
  useEffect(() => {
    window.addEventListener("online", send)
    const unregister = registerBeforePurge(sendAll)
    void send()
    return () => {
      window.removeEventListener("online", send)
      unregister()
    }
  }, [])
}
