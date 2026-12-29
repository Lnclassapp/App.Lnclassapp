import type { ReactNode } from "react"
import type { StudyRoomHeader } from "#contracts/classroom/study-rooms.ts"
import texts from "#i18n/generated/study_room_activity.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { cx } from "#web/lib/cx.ts"
import { STUDY_ROOMS_PATH, studyRoomPath } from "../study-room-helper.ts"
import { StudyRoomScreen } from "./screen.tsx"

const t = scope(texts, "study_rooms")

export type RoomProps = {
  tab: "messages" | "room"
  room: StudyRoomHeader
  /** Le nom de la page dans l'onglet. */
  title: string
  toastsBottom?: boolean
  children: ReactNode
}

/** `study_rooms/_room` : l'en-tête d'une salle et ses deux onglets, « Messages » et « Salle ». */
export function Room({ tab, room, title, toastsBottom = false, children }: RoomProps) {
  const { kind, publicId } = room
  const guest = kind === "invite"
  const path = studyRoomPath(kind, publicId)
  const count = t(".members", { count: room.members })
  const tabs = [
    { key: "messages", label: t(".tab_messages"), href: `${path}/recre` },
    { key: "room", label: t(".tab_room"), href: `${path}/seances` },
  ]
  return (
    <StudyRoomScreen
      shell={!guest}
      title={room.name}
      pageTitle={title}
      subtitle={
        kind === "privees" ? (
          <A href={path} className="underline">
            {count}
          </A>
        ) : (
          count
        )
      }
      backHref={guest ? path : STUDY_ROOMS_PATH}
      toastsBottom={toastsBottom}
    >
      <nav id="study_room_tabs" aria-label={t(".tabs_label")} className="flex gap-1 rounded-full bg-line p-1">
        {tabs.map(({ key, label, href }) => (
          <A
            key={key}
            href={href}
            aria-current={key === tab ? "page" : undefined}
            className={cx(
              "flex min-h-tap flex-1 items-center justify-center rounded-full text-base font-medium focus-visible:outline-2 focus-visible:outline-brand",
              key === tab ? "bg-white text-ink" : "text-mute",
            )}
          >
            {label}
          </A>
        ))}
      </nav>
      {children}
    </StudyRoomScreen>
  )
}
