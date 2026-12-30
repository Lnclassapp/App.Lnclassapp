import type { StudyRoomSessionsModel } from "#contracts/classroom/study-room-sessions.ts"
import texts from "#i18n/generated/study_room_activity.ts"
import { distanceOfTimeInWords, scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Group, Row } from "#web/components/screens.tsx"
import { REVEAL_LIMIT } from "#web/lib/reveal.ts"
import { studyRoomSessionPath } from "../study-room-helper.ts"
import { Room } from "../study-rooms/room.tsx"
import { newStudyRoomSessionPath } from "./lesson-picker.tsx"
import { SessionRow } from "./row.tsx"

const t = scope(texts, "study_rooms")

/** L'onglet « Salle » : la séance en cours, celles à venir, puis les terminées. */
export function StudyRoomSessions({ room, now, running, upcoming, finished }: StudyRoomSessionsModel) {
  const groups = [
    { id: "study_room_upcoming", title: t(".upcoming"), sessions: upcoming },
    { id: "study_room_finished", title: t(".finished"), sessions: finished },
  ]
  return (
    <Room tab="room" room={room} title={t(".sessions")}>
      {running.map(({ publicId, title, endsAt }, index) => (
        <section
          key={publicId}
          id={index === 0 ? "study_room_live" : undefined}
          aria-label={t(".live")}
          className="space-y-3 rounded-card bg-brand p-4 text-on-brand"
        >
          <p className="text-xs font-medium tracking-wide uppercase">{t(".live")}</p>
          <h2 className="text-xl leading-snug font-medium text-balance">{title}</h2>
          <div className="flex items-center justify-between gap-3">
            <p className="text-base">{t(".remaining", { time: distanceOfTimeInWords(now, endsAt) })}</p>
            <A
              href={studyRoomSessionPath(room, publicId)}
              className="inline-flex min-h-tap items-center rounded-full bg-white px-5 text-sm font-medium text-brand-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {t(".open_session")}
            </A>
          </div>
        </section>
      ))}
      {groups.map(
        ({ id, title, sessions }) =>
          sessions.length > 0 && (
            <Group key={id} id={id} title={title} total={sessions.length}>
              {sessions.map((session, index) => (
                <SessionRow key={session.publicId} room={room} session={session} folded={index >= REVEAL_LIMIT} />
              ))}
            </Group>
          ),
      )}
      {running.length + upcoming.length + finished.length === 0 && (
        <Group id="study_room_empty" label={t(".sessions")} total={0}>
          <Row title={t(".empty_sessions")} icon={<Icon name="calendar-days" />} tint="bg-mist" />
        </Group>
      )}
      <div className="h-20" aria-hidden="true" />
      <A
        href={newStudyRoomSessionPath(room)}
        id="study_room_schedule_fab"
        className="fixed right-5 bottom-6 z-30 inline-flex h-14 items-center gap-2 rounded-card bg-brand px-5 text-base font-medium text-on-brand shadow-lift transition active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <Icon name="plus" />
        {t(".schedule_short")}
      </A>
    </Room>
  )
}
