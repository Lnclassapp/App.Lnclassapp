import type { AssignedSheetModel } from "#contracts/classroom/student-assigned-sheets.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import classrooms from "#i18n/generated/classroom/student_classrooms.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { BackLink } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { Paper } from "#web/screens/catalog/courses/sheets/paper.tsx"
import { assignedFrame, assignedSheetTitle } from "./sheet.tsx"

const t = scope(classrooms, "classroom.student_assigned_sheets")
const sheets = scope(courses, "catalog.courses.sheets")

/** `classroom/student_assigned_sheets/show` : le sujet d'un devoir reçu, à lire avant de commencer. */
export const AssignedSheetShow = ({ model }: { model: AssignedSheetModel }) => (
  <Shell title={assignedSheetTitle(model)}>
    <BackLink label={t(".back")} href={`/students/classroom#${model.domId}`} preload={false} />
    <div className="ps-page">
      <Paper {...assignedFrame(model)} exercises={model.exercises} mode="reading" />
      <A href={`/students/classroom/devoirs/${model.domId}/remplir`} className="ps-start">
        {sheets(".start")}
      </A>
    </div>
  </Shell>
)
