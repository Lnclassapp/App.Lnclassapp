import { useEffect, useState } from "react"
import messages from "#i18n/generated/shared/offline.ts"
import { scope } from "#i18n/index.ts"
import { SERVED_EVENT, savedAt } from "#web/lib/served.ts"

const t = scope(messages, "offline.banner")
const EVENTS = ["online", "offline", SERVED_EVENT]
const two = (number: number) => String(number).padStart(2, "0")

/** Le texte d'une page gardée, date laissée à remplir : le programme d'arrière-plan l'écrit dans la page qu'il sert (`withBanner`). */
export const keptText = (audience: "student" | "teacher"): string =>
  servedFromPhone(audience, { day: "%{day}", month: "%{month}", hour: "%{hour}", minute: "%{minute}" })

/** Le texte du bandeau « Hors ligne », avec la date d'une page gardée ; null en ligne sur une page du serveur. */
export function useStatus(audience: "student" | "teacher" | null): string | null {
  const [text, setText] = useState(() => (audience ? shownText() : null))
  useEffect(() => {
    if (!audience) return
    // Le réseau est revenu : une page gardée reste à l'écran, mais elle n'est plus « hors ligne ».
    const refresh = (event?: Event) => setText(event?.type === "online" ? null : statusText(audience))
    refresh()
    for (const name of EVENTS) window.addEventListener(name, refresh)
    return () => {
      for (const name of EVENTS) window.removeEventListener(name, refresh)
    }
  }, [audience])
  return text
}

/** Ce que la page montre déjà : l'hydratation part du même texte, et le bandeau n'arrive pas en retard. */
const shownText = (): string | null =>
  typeof document === "undefined" ? null : document.querySelector("#offline_status:not([hidden]) span")?.textContent || null

function statusText(audience: "student" | "teacher"): string | null {
  const saved = savedAt()
  if (navigator.onLine !== false && !saved) return null
  if (!saved) return t(`.${audience}.offline`)
  return servedFromPhone(audience, {
    day: two(saved.getDate()),
    month: two(saved.getMonth() + 1),
    hour: two(saved.getHours()),
    minute: two(saved.getMinutes()),
  })
}

function servedFromPhone(audience: "student" | "teacher", date: Record<"day" | "month" | "hour" | "minute", string>): string {
  return `${t(`.${audience}.offline`)} ${t(".saved_on", { date: t(".date_format", date) })}`
}
