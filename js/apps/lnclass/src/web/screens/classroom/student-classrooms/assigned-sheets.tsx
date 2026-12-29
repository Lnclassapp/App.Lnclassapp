import type { StudentAssignedSheet } from "#contracts/classroom/student-classrooms.ts"
import catalogCourses from "#i18n/generated/catalog/courses.ts"
import studentClassrooms from "#i18n/generated/classroom/student_classrooms.ts"
import { l, scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"
import { REVEAL_LIMIT } from "#web/components/reveal.tsx"
import { Group, Row } from "#web/components/screens.tsx"

const t = scope(studentClassrooms, "classroom.student_classrooms")
const tKind = scope(catalogCourses, "catalog.courses.sheets.numbered_title")

/** « Exercices assignés » : un envoi de l'enseignant, une ligne, la plus récente en haut ; l'id de la ligne est l'ancre de la feuille. */
export function AssignedSheets({ sheets }: { sheets: readonly StudentAssignedSheet[] }) {
  if (sheets.length === 0) return null
  return (
    <Group id="student_classroom_assigned" title={t(".show.assigned_title")} total={sheets.length}>
      {sheets.map((sheet, index) => {
        const dated = t(".assigned_sheet.title", { date: l(sheet.assignedOn, "long") })
        return (
          <Row
            key={sheet.domId}
            id={sheet.domId}
            title={sheet.kind === "devoirs" ? dated : (sheet.notion ?? dated)}
            href={`/students/classroom/devoirs/${sheet.domId}`}
            detail={[tKind(`.${sheet.kind}`, { number: sheet.number }), note(sheet)].filter((part) => part !== null).join(" · ")}
            icon={<Icon name={sheet.rendered ? "check-circle" : "clipboard-document-list"} />}
            tint={sheet.rendered ? "bg-mist" : "bg-brand-soft"}
            folded={index >= REVEAL_LIMIT}
          />
        )
      })}
    </Group>
  )
}

function note({ rendered, dueOn }: StudentAssignedSheet): string | null {
  if (rendered) return t(".assigned_sheet.rendered")
  return dueOn === null ? null : t(".assigned_sheet.due_on", { date: l(dueOn, "due_long") })
}
