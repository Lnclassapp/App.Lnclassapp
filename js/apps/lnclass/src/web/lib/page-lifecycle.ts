import { useRouter } from "@tanstack/react-router"
import { useEffect } from "react"
import { registerServiceWorker } from "#web/pwa/register.ts"
import { clearCacheLater } from "./clear-cache.ts"
import { focusFirst } from "./dialog.ts"

type Held = { submits: [HTMLFormElement, HTMLElement | null][]; hold: (event: SubmitEvent) => void }
declare global {
  interface Window {
    __lnclassHeld?: Held | undefined
  }
}

/** Avant que React ne réponde, un envoi est retenu, puis rejoué : sinon le navigateur posterait le formulaire lui-même. */
export const HOLD_SUBMITS = `(()=>{const submits=[];const hold=(event)=>{const form=event.target;if(!form.hasAttribute("data-action-form"))return;event.preventDefault();if(!submits.some(([held])=>held===form))submits.push([form,event.submitter])};document.addEventListener("submit",hold,true);window.__lnclassHeld={submits,hold}})()`

function replaySubmits(): void {
  const held = window.__lnclassHeld
  if (!held) return
  window.__lnclassHeld = undefined
  document.removeEventListener("submit", held.hold, true)
  for (const [form, submitter] of held.submits) if (form.isConnected) form.requestSubmit(submitter)
}

/** Ce que Rails fait à chaque page : focus du bon champ, page rendue par « Retour » relue, application installée. */
export function usePageLifecycle(clearCache: boolean): void {
  const router = useRouter()
  useEffect(() => {
    replaySubmits()
    forgetLaunch()
    registerServiceWorker()
    focusFirst(document.body)
    const rendered = router.subscribe("onRendered", ({ hrefChanged }) => {
      // Pendant une recherche, le curseur reste dans le champ.
      if (hrefChanged && !document.activeElement?.closest("[data-search-form]")) focusFirst(document.body)
    })
    // « Retour » après une déconnexion ne doit pas montrer la page d'avant.
    const shown = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload()
    }
    window.addEventListener("pageshow", shown)
    return () => {
      rendered()
      window.removeEventListener("pageshow", shown)
    }
  }, [router])
  useEffect(() => clearCacheLater(clearCache), [clearCache])
}

/** `?source=app` a servi au serveur à dater l'ouverture : il ne reste pas dans l'adresse. */
function forgetLaunch(): void {
  const url = new URL(window.location.href)
  if (url.searchParams.get("source") !== "app") return
  url.searchParams.delete("source")
  // Le routeur écoute history.replaceState : l'appel direct évite une visite de plus.
  History.prototype.replaceState.call(window.history, window.history.state, "", url.href)
}
