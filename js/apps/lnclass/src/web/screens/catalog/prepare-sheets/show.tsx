import type { PrepareSheetModel } from "#contracts/catalog/prepare-sheets.ts"
import rooms from "#i18n/generated/study_room_activity.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { BackLink } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { Paper } from "#web/screens/catalog/courses/sheets/paper.tsx"
import { prepareSheetTitle, sheetFrame } from "./sheet.tsx"
import { TargetsNone } from "./targets-none.tsx"

const t = scope(rooms, "study_rooms")

/** `catalog/prepare_sheets/show` : le sujet d'une feuille de la leçon, à lire avant de commencer. */
export function PrepareSheetShow({ model }: { model: PrepareSheetModel }) {
  const { courseSlug, courseName, sheet, exercises, mode, targets, results, studentsDone, studyRoomAvailable } = model
  return (
    <Shell title={prepareSheetTitle(model)} navKey="courses">
      <BackLink label={courseName} href={`/courses/${courseSlug}#${sheet.domId}`} preload={false} />
      <TargetsNone targets={targets} />
      {studyRoomAvailable && (
        <div className="my-3">
          <Button href={`/salle-de-revision/depuis-lecon/${courseSlug}/${sheet.domId}`} variant="secondary">
            {t(".add_to_class")}
          </Button>
        </div>
      )}
      <div className="ps-page">
        <Paper
          {...sheetFrame(model)}
          exercises={exercises}
          mode={mode}
          targets={targets}
          student={results && { results, fillPath: `/courses/${courseSlug}/feuilles/${sheet.domId}/remplir` }}
          studentsDone={studentsDone}
        />
      </div>
    </Shell>
  )
}
