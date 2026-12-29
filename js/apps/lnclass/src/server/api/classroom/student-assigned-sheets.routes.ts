import type { AssignedSheetHeading, AssignedSheetModel, FillAssignedSheetModel } from "#contracts/classroom/student-assigned-sheets.ts"
import { t } from "#i18n/server.ts"
import { redoOf } from "#server/api/catalog/prepare-sheet-models.ts"
import { fillExercises, paperExercises } from "#server/api/catalog/sheet-models.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { redirectTo } from "#server/http/responses.ts"
import { type AssignedSheet, StudentAssignedSheetsQuery } from "#server/infrastructure/classroom/queries/student-assigned-sheets-query.ts"

export default (router: Router): void => {
  // Un devoir reçu de « Ma classe » : le sujet, puis la feuille à remplir.
  router.get("/api/students/classroom/devoirs/:sheet", roles("student"), (c) =>
    openSheet(c, (sheet): AssignedSheetModel => ({ ...headingOf(sheet), exercises: paperExercises(sheet.exercises) })),
  )

  router.get("/api/students/classroom/devoirs/:sheet/remplir", roles("student"), (c) =>
    openSheet(
      c,
      (sheet): FillAssignedSheetModel => ({
        ...headingOf(sheet),
        exercises: fillExercises(sheet.exercises),
        handIns: Object.fromEntries(sheet.handIns),
        redo: redoOf(c, sheet.exercises),
      }),
    ),
  )
}

/** Un devoir de sa classe principale ; inconnu ou d'une autre classe, « Ma classe » et son message. */
async function openSheet(c: AppContext, show: (sheet: AssignedSheet) => object): Promise<Response> {
  const { actor } = c.var
  const sheet = actor && (await new StudentAssignedSheetsQuery().sheet({ actor, domId: c.req.param("sheet") ?? "" }))
  return sheet ? c.json(show(sheet)) : redirectTo(c, "/students/classroom", { alert: t("catalog.courses.sheets.gone") })
}

const headingOf = (sheet: AssignedSheet): AssignedSheetHeading => ({
  domId: sheet.domId,
  kind: sheet.kind,
  number: sheet.number,
  position: sheet.position,
  total: sheet.total,
  assignedOn: sheet.assignedOn,
  dueOn: sheet.dueOn,
  notion: sheet.notion,
  remember: sheet.remember,
  notions: sheet.notions,
  courses: sheet.courses,
  materials: sheet.materials,
})
