import { type CoursesTable, db } from "@lnclass/db"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import type { Selectable } from "kysely"
import { type PrepareSheet, PrepareSheetsQuery } from "#server/infrastructure/catalog/queries/prepare-sheets-query.ts"

export type StudyRoomLessonSource = { course: Selectable<CoursesTable>; sheet: PrepareSheet; exercisePublicIds: string[] }

/** La feuille d'une leçon publiée du niveau de la classe (et de sa série, ou sans série), et ses exercices publiés. */
export class StudyRoomLessonSourceQuery {
  async call(input: {
    classroom: { level_id: number; series_id: number | null }
    courseSlug: string
    sheetKey: string
    exercisePublicId: string | null
    actor: Actor | null
  }): Promise<StudyRoomLessonSource | null> {
    const { classroom, courseSlug, sheetKey, exercisePublicId, actor } = input
    const course = await db()
      .selectFrom("courses")
      .selectAll()
      .where("slug", "=", courseSlug)
      .where("status", "=", "published")
      .where("level_id", "=", classroom.level_id)
      .executeTakeFirst()
    if (!course || (course.series_id !== null && course.series_id !== classroom.series_id)) return null
    const only = exercisePublicId === null || isBlank(exercisePublicId) ? null : [exercisePublicId]
    const sheet = (await new PrepareSheetsQuery().call({ courseSlug, actor, only })).sheet(sheetKey)
    if (!sheet || sheet.exercises.length === 0) return null
    return { course, sheet, exercisePublicIds: sheet.exercises.map(({ publicId }) => publicId) }
  }
}
