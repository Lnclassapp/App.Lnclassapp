import { ReadPublishedPolicy } from "@lnclass/domain/catalog/policies/read-published-policy"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { FillSheetModel, PrepareSheetHeading, PrepareSheetModel } from "#contracts/catalog/prepare-sheets.ts"
import type { SheetResults } from "#contracts/catalog/sheets.ts"
import { t } from "#i18n/server.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { ExerciseStudentsDoneQuery } from "#server/infrastructure/assessment/queries/exercise-students-done-query.ts"
import { StudentSheetResultsQuery } from "#server/infrastructure/assessment/queries/student-sheet-results-query.ts"
import { CourseDetailQuery } from "#server/infrastructure/catalog/queries/course-detail-query.ts"
import { type Prepare, type PrepareSheet, PrepareSheetsQuery } from "#server/infrastructure/catalog/queries/prepare-sheets-query.ts"
import { StudyRoomPilotQuery } from "#server/infrastructure/classroom/queries/study-room-pilot-query.ts"
import { redoOf, sheetHeading, targetsOf } from "./prepare-sheet-models.ts"
import { refuseOutOfLevel, refuseOutOfMaterial } from "./reads-own-level.ts"
import { fillExercises, paperExercises } from "./sheet-models.ts"

type OpenSheet = { actor: Actor; prepare: Prepare; sheet: PrepareSheet; heading: PrepareSheetHeading }

export default (router: Router): void => {
  // Le sujet complet, à lire ; pour l'enseignant, ses bascules d'envoi.
  router.get("/api/courses/:course_slug/feuilles/:sheet", signedIn(), (c) =>
    openSheet(c, async ({ actor, prepare, sheet, heading }): Promise<PrepareSheetModel> => {
      const mode = actor.isStudent ? "reading" : actor.isTeam ? "team" : "teacher"
      return {
        ...heading,
        exercises: paperExercises(sheet.exercises, { named: mode !== "reading", status: mode === "team" }),
        mode,
        targets: targetsOf(prepare, sheet),
        results: actor.isStudent ? await studentResults(actor, sheet) : null,
        studentsDone: actor.isTeam ? await studentsDone(sheet) : null,
        studyRoomAvailable: (await new StudyRoomPilotQuery().call({ actor }).limit(1).executeTakeFirst()) !== undefined,
      }
    }),
  )

  // La feuille à remplir est à l'élève ; l'enseignant et l'équipe lisent le sujet.
  router.get("/api/courses/:course_slug/feuilles/:sheet/remplir", signedIn(), (c) =>
    openSheet(c, async ({ actor, sheet, heading }): Promise<Response | FillSheetModel> => {
      if (!actor.isStudent) return redirectTo(c, `/courses/${heading.courseSlug}/feuilles/${sheet.domId}`)
      return { ...heading, exercises: fillExercises(sheet.exercises), redo: redoOf(c, sheet.exercises) }
    }),
  )
}

/** Mêmes refus que la leçon : inconnue, hors niveau, hors matière ou non publiée, elle n'existe pas. Une feuille retirée y ramène. */
async function openSheet(c: AppContext, show: (open: OpenSheet) => Promise<Response | object>): Promise<Response> {
  const { actor } = c.var
  const { course_slug: courseSlug = "", sheet: domId = "" } = c.req.param()
  const detail = actor && (await new CourseDetailQuery().call({ slug: courseSlug, actor }))
  if (!detail) return notFound(c)
  const refusal = (await refuseOutOfLevel(c, { courseSlug })) ?? (await refuseOutOfMaterial(c, { courseSlug }))
  if (refusal) return refusal

  return sendResult(c, new ReadPublishedPolicy().call({ actor, content: detail.course }), async () => {
    const prepare = await new PrepareSheetsQuery().call({ courseSlug, actor })
    const sheet = prepare.sheet(domId)
    if (!sheet) return redirectTo(c, `/courses/${courseSlug}`, { alert: t("catalog.courses.sheets.gone") })
    return show({ actor, prepare, sheet, heading: sheetHeading(prepare, sheet, detail.course) })
  })
}

/** Sa médaille, sa note et ses devoirs à rendre ; lui seul, jamais un autre élève. */
async function studentResults({ userId }: Actor, { exercises }: PrepareSheet): Promise<SheetResults> {
  const { done, due } = await new StudentSheetResultsQuery().call({
    studentId: userId,
    exercisePublicIds: exercises.map(({ publicId }) => publicId),
    duePublicIds: exercises.filter((exercise) => exercise.due).map(({ publicId }) => publicId),
  })
  return { today: toCalendarDate(systemClock.now()), done: Object.fromEntries(done), due: Object.fromEntries(due) }
}

const studentsDone = async ({ exercises }: PrepareSheet): Promise<Record<string, number>> =>
  Object.fromEntries(await new ExerciseStudentsDoneQuery().call({ exercisePublicIds: exercises.map(({ publicId }) => publicId) }))
