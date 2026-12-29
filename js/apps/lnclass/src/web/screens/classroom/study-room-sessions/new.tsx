import { ScheduleStudyRoomSession } from "@lnclass/domain/classroom/use-cases/schedule-study-room-session"
import type { ReactNode } from "react"
import type { NewStudyRoomSessionModel, StudyRoomSessionForm } from "#contracts/classroom/study-room-sessions.ts"
import texts from "#i18n/generated/study_room_activity.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Group, Row } from "#web/components/screens.tsx"
import { studyRoomPath } from "../study-room-helper.ts"
import { useInShell } from "../study-room-invitations/unavailable.tsx"
import { StudyRoomScreen } from "../study-rooms/screen.tsx"
import { LessonPicker, newStudyRoomSessionPath, RowChevron } from "./lesson-picker.tsx"

const t = scope(texts, "study_rooms")
const FIELD = "block min-h-tap w-full rounded-ln border border-line bg-white px-3 py-2 text-ink"
const QUESTIONS = Array.from({ length: ScheduleStudyRoomSession.MAX_QUESTIONS }, (_, index) => index)

/** Programmer une séance : un sujet libre, ou une leçon choisie en deux étapes. */
export function NewStudyRoomSession({ model }: { model: NewStudyRoomSessionModel }) {
  const { room } = model
  const shell = useInShell() && room.kind !== "invite"
  const list = `${studyRoomPath(room.kind, room.publicId)}/seances`
  const back = {
    sheet: () => newStudyRoomSessionPath(room, { from: "lesson" }),
    course: () => newStudyRoomSessionPath(room),
    form: () => (model.step === "form" && model.source ? newStudyRoomSessionPath(room, { course_slug: model.source.courseSlug }) : list),
  }[model.step]()
  const subtitle = { sheet: model.step === "sheet" ? model.course.name : "", course: t(".pick_course"), form: room.name }[model.step]
  return (
    <StudyRoomScreen shell={shell} title={t(".schedule")} subtitle={subtitle} backHref={back}>
      {model.step !== "form" ? (
        <LessonPicker model={model} />
      ) : (
        <>
          {model.canPickLesson && (
            <Group id="study_room_from_lesson" label={t(".from_lesson")} total={1}>
              <Row
                title={t(".from_lesson")}
                detail={t(".from_lesson_hint")}
                icon={<Icon name="book-open" />}
                trailing={<RowChevron />}
                href={newStudyRoomSessionPath(room, { from: "lesson" })}
              />
            </Group>
          )}
          <SessionForm action={list} {...model} />
        </>
      )}
    </StudyRoomScreen>
  )
}

const Label = ({ id, children }: { id: string; children: ReactNode }) => (
  <label htmlFor={id} className="mb-1 block text-sm font-medium text-mute">
    {children}
  </label>
)

const SessionForm = ({ action, source, values }: StudyRoomSessionForm & { action: string }) => (
  <ActionForm action={action} className="space-y-4 rounded-card bg-white p-4">
    <div>
      <Label id="title">{t(".title")}</Label>
      <input type="text" id="title" name="title" defaultValue={values.title} required maxLength={120} className={FIELD} />
    </div>
    <div>
      <Label id="instructions">{t(".instructions")}</Label>
      <textarea id="instructions" name="instructions" defaultValue={values.instructions} rows={3} maxLength={4000} className={FIELD} />
    </div>
    {source ? (
      <>
        <input type="hidden" name="course_slug" value={source.courseSlug} />
        <input type="hidden" name="sheet" value={source.sheet} />
        <div>
          <Label id="exercise_public_id">{t(".exercises")}</Label>
          <select id="exercise_public_id" name="exercise_public_id" defaultValue={values.exercisePublicId} className={FIELD}>
            <option value="">{t(".all_exercises")}</option>
            {source.exercises.map(({ publicId, title }) => (
              <option key={publicId} value={publicId}>
                {title}
              </option>
            ))}
          </select>
        </div>
      </>
    ) : (
      <fieldset className="space-y-3">
        <legend className="mb-1 text-sm font-medium text-mute">{t(".questions")}</legend>
        {QUESTIONS.map((index) => (
          <QuestionFields key={index} index={index} />
        ))}
      </fieldset>
    )}
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="mb-1 text-sm font-medium text-mute">{t(".time_zone")}</legend>
      <div>
        <Label id="starts_at">{t(".starts_at")}</Label>
        <input type="datetime-local" id="starts_at" name="starts_at" defaultValue={values.startsAt} required className={FIELD} />
      </div>
      <div>
        <Label id="ends_at">{t(".ends_at")}</Label>
        <input type="datetime-local" id="ends_at" name="ends_at" defaultValue={values.endsAt} required className={FIELD} />
      </div>
    </fieldset>
    <Button type="submit">{t(".publish")}</Button>
  </ActionForm>
)

function QuestionFields({ index }: { index: number }) {
  const field = (name: string) => ({ id: `questions_${index}_${name}`, name: `questions[${index}][${name}]`, className: FIELD })
  const [type, prompt, details] = [field("type"), field("prompt"), field("details")]
  return (
    <details className="rounded-ln bg-mist p-3" open={index === 0}>
      <summary className="min-h-tap cursor-pointer font-medium">{t(".question", { number: index + 1 })}</summary>
      <Label id={type.id}>{t(".question_type")}</Label>
      <select {...type} defaultValue="written">
        {ScheduleStudyRoomSession.QUESTION_TYPES.map((kind) => (
          <option key={kind} value={kind}>
            {t.dynamic(`.types.${kind}`)}
          </option>
        ))}
      </select>
      <Label id={prompt.id}>{t(".question_prompt")}</Label>
      <textarea {...prompt} maxLength={2000} rows={2} />
      <Label id={details.id}>{t(".question_details")}</Label>
      <textarea {...details} maxLength={2000} rows={2} />
    </details>
  )
}
