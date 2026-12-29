import type { FillSheetModel } from "#contracts/catalog/prepare-sheets.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { BackLink } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useShell } from "#web/lib/shell-context.tsx"
import { Sheet } from "#web/screens/catalog/courses/sheets/sheet.tsx"
import { prepareSheetTitle, sheetFrame } from "./sheet.tsx"

const t = scope(courses, "catalog.courses.sheets")

/** `catalog/prepare_sheets/fill` : une feuille de la leçon, à remplir par l'élève. */
export function PrepareSheetFill({ model }: { model: FillSheetModel }) {
  const { courseSlug, sheet, exercises, redo } = model
  const { domId, number, note } = sheet
  const { offlineKey } = useShell()
  const subject = sheet.kind === "subject"
  return (
    <Shell title={prepareSheetTitle(model)} navKey="courses">
      <BackLink label={t(".read_subject")} href={`/courses/${courseSlug}/feuilles/${domId}`} preload={false} />
      <div className="ps-page">
        <Sheet
          key={domId}
          {...sheetFrame(model)}
          exercises={exercises}
          box={note === null ? null : { label: t(subject ? ".notions" : ".remember"), text: note }}
          footer={t(subject ? ".footer_subject" : ".footer_notion", { number })}
          resetLabel={t(subject ? ".reset_subject" : ".reset_notion")}
          owner={offlineKey ?? "visitor"}
          redoExercise={redo}
        />
      </div>
    </Shell>
  )
}
