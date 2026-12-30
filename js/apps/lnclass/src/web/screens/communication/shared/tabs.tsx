import messages from "#i18n/generated/communication/messages.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { cx } from "#web/lib/cx.ts"
import type { Role } from "#web/lib/shell.ts"

const t = scope(messages, "communication.tabs")
const PATHS = { received: "/announcements", mine: "/announcements/mine", moderation: "/announcements/moderation" } as const

export type AnnouncementTab = keyof typeof PATHS
export type AnnouncementTabsProps = {
  role: Role
  current: AnnouncementTab
  /** Pilote : un enseignant qui n'écrit pas d'annonces n'a pas d'onglets. */
  teacherAnnouncements?: boolean
}

function tabsOf(role: Role, teacherAnnouncements: boolean): readonly AnnouncementTab[] {
  switch (role) {
    case "teacher":
      return teacherAnnouncements ? ["received", "mine"] : []
    case "school_admin":
      return ["received", "mine", "moderation"]
    case "team":
      return ["mine", "moderation"]
    case "student":
      return []
  }
}

/** `communication/shared/_tabs` : un lien par onglet du rôle ; l'élève n'en a aucun. */
export function AnnouncementTabs({ role, current, teacherAnnouncements = false }: AnnouncementTabsProps) {
  const tabs = tabsOf(role, teacherAnnouncements)
  if (tabs.length === 0) return null
  return (
    <nav id="announcement-tabs" aria-label={t(".label")} className="scrollbar-none mb-5 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((tab) => (
        <A
          key={tab}
          href={PATHS[tab]}
          aria-current={tab === current ? "page" : undefined}
          className={cx(
            "inline-flex min-h-tap items-center border-b-2 px-4 text-sm font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand",
            tab === current ? "border-brand text-ink" : "border-transparent text-mute hover:text-ink",
          )}
        >
          {tab !== "moderation" ? t(`.${tab}`) : t(role === "team" ? ".all" : ".school")}
        </A>
      ))}
    </nav>
  )
}
