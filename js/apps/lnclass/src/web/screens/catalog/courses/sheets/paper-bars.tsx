import type { ReactNode } from "react"
import type { SheetResults } from "#contracts/catalog/sheets.ts"
import badges from "#i18n/generated/assessment/badges.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Icon } from "#web/components/icon.tsx"

const t = scope(courses, "catalog.courses.sheets.paper.card")
const badge = scope(badges, "assessment.badges")

/** La page de résultat d'une copie, qui ramène à cette feuille. */
export const resultPath = (sessionPublicId: string, returnTo: "sheet" | "class", sheet: string): string =>
  `/sessions/${sessionPublicId}/result?${new URLSearchParams({ return_to: returnTo, sheet })}`

type StudentBarProps = {
  exerciseId: string
  results: SheetResults
  /** La feuille à remplir. */
  fillPath: string
  sheetId: string
}

/** La barre de l'élève : « Commencer », ou « Voir ma correction » et sa médaille ; jamais celle d'un autre élève. */
export function StudentBar({ exerciseId, results, fillPath, sheetId }: StudentBarProps) {
  const done = results.done[exerciseId]
  if (!done)
    return (
      <div className="ps-xcard-bar">
        <A href={`${fillPath}#sheet-exercise-${exerciseId}`} className="ps-xcard-go" preload={false}>
          <svg className="ps-xcard-go-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M7 4.5v15l13-7.5z" />
          </svg>
          {t(".start")}
        </A>
        <span className="ps-xcard-none">{t(Object.hasOwn(results.due, exerciseId) ? ".class_homework" : ".not_done")}</span>
      </div>
    )
  const medal = done.tier && badge(`.levels.${done.tier}`)
  return (
    <div className="ps-xcard-bar">
      <A href={resultPath(done.sessionPublicId, "sheet", sheetId)} className="ps-xcard-go ps-xcard-correction" preload={false}>
        {t("catalog.courses.sheets.see_correction")}
      </A>
      <span className="ps-xcard-mine">
        {medal ? (
          <>
            <span className="ps-xcard-medal" data-medal={done.tier} role="img" aria-label={medal}>
              <Icon name="medal" variant="solid" className="ps-xcard-medal-icon" />
            </span>
            <span>{medal}</span> <small>{t(".grade", { grade: done.gradeOn20 })}</small>
          </>
        ) : (
          <span>{badge(".redo")}</span>
        )}
      </span>
    </div>
  )
}

/** La barre de l'équipe : assigner (jamais un brouillon), et combien d'élèves l'ont fait. */
export const TeamBar = ({ draft, studentsDone, children }: { draft: boolean; studentsDone: number; children: ReactNode }) => (
  <div className="ps-xcard-bar">
    {draft ? <span className="ps-xcard-none ps-xcard-draft">{t(".draft")}</span> : <div className="ps-xcard-assign">{children}</div>}
    <span className="ps-xcard-none ps-xcard-done">{t(".students_done", { count: studentsDone })}</span>
  </div>
)
