import { useContext } from "react"
import type { StudyRoomRef } from "#contracts/classroom/study-room-copies.ts"
import type { StudyRoomSessionRowModel } from "#contracts/classroom/study-room-sessions.ts"
import texts from "#i18n/generated/study_room_activity.ts"
import { l, scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ButtonTo } from "#web/components/action-form.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Unfolded } from "#web/components/screens.tsx"
import { studyRoomSessionPath } from "../study-room-helper.ts"

const t = scope(texts, "study_rooms")

/** Une séance de la liste : le lien, et à côté « Participer » ou « Inscrit ». */
export function SessionRow({ room, session, folded }: { room: StudyRoomRef; session: StudyRoomSessionRowModel; folded: boolean }) {
  const unfolded = useContext(Unfolded)
  const { publicId, title, startsAt, state } = session
  const path = studyRoomSessionPath(room, publicId)
  return (
    <li hidden={folded && !unfolded} className="flex items-center pr-4">
      <A
        href={path}
        preload={false}
        className="flex min-h-tap min-w-0 flex-1 items-center gap-3 px-4 py-2.5 transition hover:bg-mist focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-ln bg-tint-yellow text-brand-strong" aria-hidden="true">
          <Icon name="calendar-days" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-base leading-snug font-medium text-pretty text-ink">{title}</span>
          <span className="block text-sm text-mute">{l(startsAt, "short")}</span>
        </span>
        {state === "none" && (
          <span className="text-mute">
            <Icon name="chevron-right" variant="mini" />
          </span>
        )}
      </A>
      {state === "open" && (
        <ButtonTo
          action={`${path}/participation`}
          className="min-h-tap shrink-0 cursor-pointer rounded-full bg-brand-soft px-4 text-sm font-medium text-brand-strong"
        >
          {t(".join")}
        </ButtonTo>
      )}
      {state === "enrolled" && <span className="shrink-0 text-sm font-medium text-success">{t(".enrolled")}</span>}
    </li>
  )
}
