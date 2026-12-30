import type { SheetSuccess } from "#contracts/catalog/sheets.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"

const t = scope(courses, "catalog.courses.sheets.success")

/** `catalog/courses/sheets/_success` : « n / N élèves ont réussi », jamais un pourcentage ni une couleur selon le taux. */
export function Success({ exerciseId, success }: { exerciseId: string; success: SheetSuccess }) {
  const { presentCount, doneCount, passedCount } = success
  return (
    <p className="ps-success" id={`sheet-success-${exerciseId}`}>
      {doneCount > 0 ? t(presentCount === 1 ? ".one" : ".other", { passed: passedCount, count: presentCount }) : t(".none")}
    </p>
  )
}
