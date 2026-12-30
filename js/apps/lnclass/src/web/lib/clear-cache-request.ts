import { callApi } from "./api.ts"
import { store } from "./storage.ts"

/** Chargé seulement après une déconnexion : aucune page ne le porte. La note part quand le serveur a répondu. */
export async function clearCache(note: string): Promise<void> {
  if (document.readyState !== "complete") {
    await new Promise((resolve) => window.addEventListener("load", resolve, { once: true }))
  }
  const { ok, status } = await callApi("/session/cache", { method: "post" })
  if (!ok) throw new Error(`lnclass : cache non vidé (${status})`)
  store("local", note, null)
}
