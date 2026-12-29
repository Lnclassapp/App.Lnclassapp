import type { FillAssignedSheetModel } from "#contracts/classroom/student-assigned-sheets.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import classrooms from "#i18n/generated/classroom/student_classrooms.ts"
import { l, scope, toSentence } from "#i18n/index.ts"
import { BackLink } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useShell } from "#web/lib/shell-context.tsx"
import { Sheet } from "#web/screens/catalog/courses/sheets/sheet.tsx"
import { assignedFrame, assignedSheetTitle } from "./sheet.tsx"

const t = scope(classrooms, "classroom.student_classrooms.assigned_sheet")
const sheets = scope(courses, "catalog.courses.sheets")

/** `classroom/student_assigned_sheets/fill` : un devoir reçu, à remplir et à rendre à l'enseignant. */
export function AssignedSheetFill({ model }: { model: FillAssignedSheetModel }) {
  const { domId, kind, dueOn, remember, notions, exercises, handIns, redo } = model
  const { offlineKey } = useShell()
  const text = kind === "devoirs" ? toSentence(notions) : remember
  return (
    <Shell title={assignedSheetTitle(model)}>
      <BackLink label={sheets(".read_subject")} href={`/students/classroom/devoirs/${domId}`} preload={false} />
      <div className="ps-page">
        <Sheet
          key={domId}
          {...assignedFrame(model)}
          subtitle={dueOn && t(".due_on", { date: l(dueOn, "due_long") })}
          exercises={exercises}
          box={text ? { label: sheets(kind === "devoirs" ? ".notions" : ".remember"), text } : null}
          footer={sheets(".brand_line", { course: sheets(`.${kind}_section`) })}
          returnTo="class"
          handIns={handIns}
          owner={offlineKey ?? "visitor"}
          redoExercise={redo}
        />
      </div>
    </Shell>
  )
}
