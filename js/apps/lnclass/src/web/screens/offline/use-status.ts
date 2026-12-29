import { useEffect, useState } from "react"
import messages from "#i18n/generated/shared/offline.ts"
import { scope } from "#i18n/index.ts"
import { SERVED_EVENT, savedAt } from "#web/lib/served.ts"

const t = scope(messages, "offline.banner")
const EVENTS = ["online", "offline", SERVED_EVENT]
const two = (number: number) => String(number).padStart(2, "0")

/** Le texte du bandeau « Hors ligne », avec la date d'une page gardée ; null en ligne sur une page du serveur. */
export function useStatus(audience: "student" | "teacher" | null): string | null {
  const [text, setText] = useState<string | null>(null)
  useEffect(() => {
    if (!audience) return
    const refresh = () => setText(statusText(audience))
    refresh()
    for (const name of EVENTS) window.addEventListener(name, refresh)
    return () => {
      for (const name of EVENTS) window.removeEventListener(name, refresh)
    }
  }, [audience])
  return text
}

function statusText(audience: "student" | "teacher"): string | null {
  const saved = savedAt()
  if (navigator.onLine !== false && !saved) return null
  if (!saved) return t(`.${audience}.offline`)
  const date = t(".date_format", {
    day: two(saved.getDate()),
    month: two(saved.getMonth() + 1),
    hour: two(saved.getHours()),
    minute: two(saved.getMinutes()),
  })
  return `${t(`.${audience}.offline`)} ${t(".saved_on", { date })}`
}
