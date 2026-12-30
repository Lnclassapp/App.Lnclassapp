import type { ClassroomPrepareSheetModel } from "#contracts/classroom/classroom-prepare-sheets.ts"
import { BackLink } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { Paper } from "#web/screens/catalog/courses/sheets/paper.tsx"
import { prepareSheetTitle, sheetFrame } from "#web/screens/catalog/prepare-sheets/sheet.tsx"
import { TargetsNone } from "#web/screens/catalog/prepare-sheets/targets-none.tsx"

/** `classroom/classroom_prepare_sheets/show` : le sujet d'une feuille lu depuis une classe, avec les bascules de cette classe. */
export function ClassroomPrepareSheet({ model }: { model: ClassroomPrepareSheetModel }) {
  const { classroomPublicId, courseSlug, courseName, sheet, exercises, mode, canAssign, targets, success, medals, studentsDone } = model
  return (
    <Shell title={prepareSheetTitle(model)} navKey="classrooms">
      <BackLink label={courseName} href={`/classrooms/${classroomPublicId}/courses/${courseSlug}#${sheet.domId}`} preload={false} />
      <TargetsNone targets={targets} />
      <div className="ps-page">
        <Paper
          {...sheetFrame(model)}
          exercises={exercises}
          mode={mode}
          targets={targets}
          canAssign={canAssign}
          success={success}
          medals={medals}
          studentsDone={studentsDone}
        />
      </div>
    </Shell>
  )
}
