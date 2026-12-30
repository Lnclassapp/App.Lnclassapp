import { useEffect } from "react"
import { REQUEST_HEADER } from "#web/lib/api.ts"
import { useShell } from "#web/lib/shell-context.tsx"

const EVENTS = ["pointerdown", "keydown", "touchstart", "scroll"]
const INTERVAL = 60_000
const ROLES = ["student", "teacher", "school_admin"]

/** Le battement de présence : une fois par minute, page visible et personne active ; ni l'équipe, ni un visiteur. */
export function Presence() {
  const { user } = useShell()
  const counted = user !== null && ROLES.includes(user.role)
  useEffect(() => {
    if (!counted) return
    let lastInteraction = 0
    const remember = () => {
      lastInteraction = Date.now()
    }
    const beat = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastInteraction >= INTERVAL) return
      fetch("/api/analytics/presence", { method: "POST", headers: { [REQUEST_HEADER]: "1" }, credentials: "same-origin", keepalive: true })
        .then((response) => {
          if (response.status !== 204) console.warn(`présence : réponse ${response.status}`)
        })
        .catch(() => {}) // hors ligne : cette minute n'est pas comptée
    }
    for (const name of EVENTS) window.addEventListener(name, remember, { passive: true, capture: true })
    const timer = setInterval(beat, INTERVAL)
    return () => {
      for (const name of EVENTS) window.removeEventListener(name, remember, { capture: true })
      clearInterval(timer)
    }
  }, [counted])
  return null
}
