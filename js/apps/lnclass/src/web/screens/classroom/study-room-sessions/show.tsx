import { useContext } from "react"
import type { StudyRoomSessionModel } from "#contracts/classroom/study-room-sessions.ts"
import activity from "#i18n/generated/study_room_activity.ts"
import composition from "#i18n/generated/study_room_composition.ts"
import results from "#i18n/generated/study_room_results.ts"
import { l, scope } from "#i18n/index.ts"
import { ButtonTo } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { MathText } from "#web/components/rich-html.tsx"
import { Group, Unfolded } from "#web/components/screens.tsx"
import { cx } from "#web/lib/cx.ts"
import { REVEAL_LIMIT } from "#web/lib/reveal.ts"
import { useShell } from "#web/lib/shell-context.tsx"
import { studyRoomQuestionNumber } from "../study-room-copies/question.tsx"
import { studyRoomAnswerText, studyRoomDraftKey, studyRoomDuration, studyRoomPath, studyRoomSessionPath } from "../study-room-helper.ts"
import { useInShell } from "../study-room-invitations/unavailable.tsx"
import { StudyRoomScreen } from "../study-rooms/screen.tsx"
import { useStudyRoomCountdown } from "../use-study-room-countdown.ts"
import { useStudyRoomLeftovers } from "../use-study-room-leftovers.ts"

const t = scope(activity, "study_rooms")
const waiting = scope(composition, "study_rooms.attente")
const composing = scope(composition, "study_rooms.composition")
const ended = scope(composition, "study_rooms.terminee")
const after = scope(results, "study_rooms.terminee")

type Props = { session: StudyRoomSessionModel }

/** Une séance : l'attente, la porte d'entrée de la composition, puis la version retenue. */
export function StudyRoomSession({ session }: Props) {
  const { room, publicId, title, instructions, state, lesson, participation, compose, retained, participants } = session
  const shell = useInShell() && room.kind !== "invite"
  const path = studyRoomSessionPath(room, publicId)
  const roomPath = studyRoomPath(room.kind, room.publicId)
  const label = state === "closed" ? ended(".title") : t(`.${state}`)
  return (
    <StudyRoomScreen shell={shell} title={title} subtitle={room.name} backHref={`${roomPath}/seances`}>
      <section className="space-y-3 rounded-card bg-white p-4" aria-label={label}>
        <p id="study_room_state" className="text-base font-medium text-ink">
          {label}
        </p>
        <Schedule session={session} />
        {instructions !== "" && (
          <>
            <h2 className="text-sm font-medium text-mute">{t(".instructions")}</h2>
            <div className="break-words whitespace-pre-wrap text-ink">{instructions}</div>
          </>
        )}
        {lesson && <p className="text-sm text-ink">{t(".lesson_source", { name: lesson.name, count: lesson.exercisesCount })}</p>}
        {participation && (
          <p role="status" className="text-sm text-mute">
            {participation === "removed" ? t(".removed") : state === "waiting" ? waiting(".joined_hint") : t(".joined")}
          </p>
        )}
        {session.canJoin && (
          <ButtonTo action={`${path}/participation`} className="ui-button ui-button-primary ui-button-md">
            {t(".join")}
          </ButtonTo>
        )}
        {compose && (
          <Button href={`${path}/copie`} id="study_room_compose">
            {compose.kind === "late"
              ? composing(".start_late", { time: studyRoomDuration(compose.remaining) })
              : composing(`.${compose.kind}`)}
          </Button>
        )}
        {session.resultsOpen ? (
          <Button href={`${path}/resultats`} id="study_room_results_link">
            {after(".see_results")}
          </Button>
        ) : (
          session.retentionOver && (
            <p id="study_room_retention_over" className="text-sm text-mute">
              {after(".retention_over")}
            </p>
          )
        )}{" "}
        <Button href={`${roomPath}/recre?subject=${publicId}`} variant="secondary">
          {t(".discuss")}
        </Button>
      </section>
      {retained && <Retained publicId={publicId} {...retained} />}
      {participants.length > 0 && (
        <Group id="study_room_participants" title={t(".participants")} total={participants.length}>
          {participants.map((student, index) => (
            <Participant key={student.publicId} path={path} student={student} folded={index >= REVEAL_LIMIT} />
          ))}
        </Group>
      )}
    </StudyRoomScreen>
  )
}

function Schedule({ session }: Props) {
  const { state, startsAt, endsAt } = session
  const time = l(endsAt, "short")
  if (state === "running") return <p className="text-sm text-mute">{composing(".running_hint", { time })}</p>
  if (state === "closed") return <p className="text-sm text-mute">{ended(".closed_at", { time })}</p>
  return (
    <>
      <Countdown session={session} />
      <p className="text-sm text-ink">{waiting(".opens_at", { time: l(startsAt, "short") })}</p>
      <p className="text-sm text-ink">{waiting(".closes_at", { time })}</p>
    </>
  )
}

const Countdown = ({ session }: Props) => {
  const left = useStudyRoomCountdown(session)
  return (
    <div className="rounded-ln bg-brand-soft p-4 text-brand-strong">
      <p className="text-sm">{waiting(".opens_in")}</p>
      <p className="text-2xl font-medium tabular-nums">{studyRoomDuration(left)}</p>
    </div>
  )
}

type RetainedCopy = NonNullable<StudyRoomSessionModel["retained"]>
/** La version retenue ; un avis dit ce qui est resté sur l'appareil. */
function Retained({ publicId, copy, railsDraftKey }: RetainedCopy & { publicId: string }) {
  const { offlineKey } = useShell()
  const hasLeftovers = useStudyRoomLeftovers(studyRoomDraftKey(publicId, offlineKey), railsDraftKey)
  return (
    <section id="study_room_retained" aria-labelledby="study_room_retained_title" className="space-y-3">
      <h2 id="study_room_retained_title" className="px-4 text-sm font-medium text-mute">
        {ended(".retained")}
      </h2>
      <p role="status" hidden={!hasLeftovers} className="rounded-card bg-tint-yellow p-4 text-sm text-ink">
        {ended(".device_leftovers")}
      </p>
      {copy ? (
        <div className="overflow-hidden rounded-card bg-white py-1">
          <ul className="divide-y divide-line">
            {copy.questions.map((question) => {
              const text = studyRoomAnswerText(question, copy.answers[question.key])
              return (
                <li key={question.key} className="space-y-1 px-4 py-3">
                  <p className="text-sm text-mute">{studyRoomQuestionNumber(question.key)}</p>
                  <MathText as="p" className="text-base font-medium break-words text-ink" text={question.prompt} />
                  <MathText
                    as="p"
                    className={cx("text-base break-words", text ? "text-ink" : "text-mute")}
                    text={text ?? ended(".unanswered")}
                  />
                </li>
              )
            })}
          </ul>
        </div>
      ) : (
        <p className="rounded-card bg-white p-4 text-base text-mute">{ended(".no_copy")}</p>
      )}
    </section>
  )
}

type ParticipantProps = { path: string; student: StudyRoomSessionModel["participants"][number]; folded: boolean }
const Participant = ({ path, student, folded }: ParticipantProps) => {
  const unfolded = useContext(Unfolded)
  return (
    <li hidden={folded && !unfolded} className="flex min-h-tap items-center justify-between gap-3 px-4 py-2">
      <span className="min-w-0 flex-1 text-base font-medium text-ink">{student.name}</span>
      <ButtonTo action={`${path}/participants/${student.publicId}`} method="delete" className="min-h-tap text-sm text-brand-strong">
        {t(".remove")}
      </ButtonTo>
    </li>
  )
}
