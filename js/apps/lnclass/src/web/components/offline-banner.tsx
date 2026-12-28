import { useEffect, useState } from "react"
import messages from "#i18n/generated/shared/offline.ts"
import { scope } from "#i18n/index.ts"
import type { Role } from "#web/lib/shell.ts"
import { Icon } from "./icon.tsx"

const t = scope(messages, "offline.banner")
const two = (number: number) => String(number).padStart(2, "0")

/** `shared/offline/status_banner` : « Hors ligne » pour l'élève et l'enseignant, et la date d'une page gardée. */
export function OfflineBanner({ role }: { role: Role }) {
  const [text, setText] = useState<string | null>(null)
  useEffect(() => {
    if (role !== "student" && role !== "teacher") return
    const refresh = () => setText(bannerText(role))
    refresh()
    window.addEventListener("online", refresh)
    window.addEventListener("offline", refresh)
    return () => {
      window.removeEventListener("online", refresh)
      window.removeEventListener("offline", refresh)
    }
  }, [role])
  if (role !== "student" && role !== "teacher") return null
  return (
    <div
      id="offline_status"
      hidden={text === null}
      role="status"
      className="mx-gutter mt-4 mb-4 flex items-center gap-2 rounded-card bg-mist px-4 py-2 text-sm text-ink lg:mx-8"
    >
      <Icon name="signal-slash" size="sm" />
      <span>{text}</span>
    </div>
  )
}

function bannerText(role: "student" | "teacher"): string | null {
  // Posé par le programme d'arrière-plan sur une page gardée.
  const value = document.querySelector<HTMLMetaElement>('meta[name="lnclass-offline-served"]')?.content
  const saved = value ? new Date(value) : null
  const savedAt = saved && !Number.isNaN(saved.getTime()) ? saved : null
  if (navigator.onLine !== false && !savedAt) return null
  if (!savedAt) return t(`.${role}.offline`)
  const date = t(".date_format", {
    day: two(savedAt.getDate()),
    month: two(savedAt.getMonth() + 1),
    hour: two(savedAt.getHours()),
    minute: two(savedAt.getMinutes()),
  })
  return `${t(`.${role}.offline`)} ${t(".saved_on", { date })}`
}
