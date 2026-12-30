import { ManageSchoolStructurePolicy } from "@lnclass/domain/school/policies/manage-school-structure-policy"
import { type DirectionLevelModel, DirectionLevelQueryParams, type LevelClassroomModel } from "#contracts/school-admin/levels.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { type StudentWorkClassroomRow, StudentWorkQuery } from "#server/infrastructure/school/queries/student-work-query.ts"
import { gestureAllowed, ownSchool, rankNote, readOwnSchool } from "./base.ts"

const classroomModel = (row: StudentWorkClassroomRow): LevelClassroomModel => {
  const { publicId, name, studentsCount, teachersCount, assignmentsCount, submittedCount, medals } = row
  const shown = { publicId, name, studentsCount, teachersCount }
  return row.isArchived
    ? { ...shown, archived: true }
    : { ...shown, archived: false, assignmentsCount, submittedCount, medals: medals ?? {} }
}

/** La page d'un niveau ; ?archives=1 montre toutes ses classes archivées. */
export default (router: Router): void => {
  router.get("/api/school-admin/levels/:slug", roles("school_admin"), ownSchool, async (c) => {
    const { actor, schoolId } = c.var
    const archives = readQuery(c, DirectionLevelQueryParams).archives === "1"
    const level = await new StudentWorkQuery().level({ schoolId, slug: c.req.param("slug"), archives })
    if (level === null) return notFound(c)

    const standing = { actor, school: await readOwnSchool(schoolId) }
    const manageable = gestureAllowed(new ManageSchoolStructurePolicy(), standing)
    return c.json({
      name: level.levelName,
      slug: level.levelSlug,
      activeCount: level.activeClassrooms.length,
      studentsCount: level.studentsCount,
      teachersCount: level.teachersCount,
      classrooms: level.classrooms.map(classroomModel),
      olderArchivesCount: level.olderArchivesCount,
      archivesShown: archives && level.olderArchivesCount > 0,
      manageable,
      rankNote: rankNote(standing, { allowed: manageable, hideable: level.classrooms.length > 0 }),
    } satisfies DirectionLevelModel)
  })
}
