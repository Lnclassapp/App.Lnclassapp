import type { StudyRoomRef } from "#contracts/classroom/study-room-copies.ts"
import type { NewStudyRoomSessionModel, StudyRoomLessonSheet } from "#contracts/classroom/study-room-sessions.ts"
import sheetTexts from "#i18n/generated/catalog/courses.ts"
import texts from "#i18n/generated/study_room_activity.ts"
import { scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"
import { Group, Row } from "#web/components/screens.tsx"
import { REVEAL_LIMIT } from "#web/lib/reveal.ts"
import { studyRoomPath } from "../study-room-helper.ts"

const t = scope(texts, "study_rooms")
const numbered = scope(sheetTexts, "catalog.courses.sheets.numbered_title")

/** « Programmer une séance » ; query : la leçon déjà choisie. */
export function newStudyRoomSessionPath({ kind, publicId }: StudyRoomRef, query: Record<string, string> = {}): string {
  const search = new URLSearchParams(query).toString()
  return `${studyRoomPath(kind, publicId)}/seances/nouvelle${search && `?${search}`}`
}

export const RowChevron = () => (
  <span className="text-mute">
    <Icon name="chevron-right" variant="mini" />
  </span>
)

type Step = Exclude<NewStudyRoomSessionModel, { step: "form" }>

/** « Depuis un cours » : le cours, puis la fiche, avant le formulaire. */
export const LessonPicker = ({ model }: { model: Step }) => (model.step === "sheet" ? <Sheets {...model} /> : <Courses {...model} />)

const Courses = ({ room, courses }: Extract<Step, { step: "course" }>) => (
  <Group id="study_room_courses" label={t(".pick_course")} total={courses.length}>
    {courses.length === 0 && <Row title={t(".no_courses")} icon={<Icon name="book-open" />} tint="bg-mist" />}
    {courses.map(({ slug, name }, index) => (
      <Row
        key={slug}
        title={name}
        icon={<Icon name="book-open" />}
        trailing={<RowChevron />}
        href={newStudyRoomSessionPath(room, { course_slug: slug })}
        folded={index >= REVEAL_LIMIT}
      />
    ))}
  </Group>
)

const KINDS: readonly StudyRoomLessonSheet["kind"][] = ["interros", "devoirs"]
const Sheets = ({ room, course, sheets }: Extract<Step, { step: "sheet" }>) => (
  <>
    {KINDS.map((kind) => {
      const listed = sheets.filter((sheet) => sheet.kind === kind)
      return (
        listed.length > 0 && (
          <Group key={kind} id={`study_room_sheets_${kind}`} title={t(`.sheet_${kind}`)} total={listed.length}>
            {listed.map(({ domId, number, title }, index) => (
              <Row
                key={domId}
                title={numbered(`.${kind}`, { number })}
                detail={title}
                icon={<Icon name="document-text" />}
                trailing={<RowChevron />}
                href={newStudyRoomSessionPath(room, { course_slug: course.slug, sheet: domId })}
                folded={index >= REVEAL_LIMIT}
              />
            ))}
          </Group>
        )
      )
    })}
    {sheets.length === 0 && (
      <Group id="study_room_sheets_none" label={t(".pick_sheet")} total={1}>
        <Row title={t(".no_sheets")} icon={<Icon name="document-text" />} tint="bg-mist" />
      </Group>
    )}
  </>
)
