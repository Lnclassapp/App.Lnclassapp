import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { StudentArchiveModel } from "#contracts/classroom/student-archives.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { StudentArchiveQuery } from "#server/infrastructure/classroom/queries/student-archive-query.ts"

export default (router: Router): void => {
  // « Mon historique », avec ou sans classe active.
  router.get("/api/students/archive", roles("student"), async (c) => {
    const { classrooms, results, completedCount } = await new StudentArchiveQuery().call({ studentId: c.var.actor.userId })
    return c.json<StudentArchiveModel>({
      today: toCalendarDate(new Date()),
      completedCount,
      results: results.map(({ exerciseTitle, materialName, materialSlug, scorePercent, completedAt, medal }) => ({
        exerciseTitle,
        materialName,
        materialSlug,
        scorePercent,
        completedOn: toCalendarDate(completedAt),
        medal,
      })),
      classrooms: classrooms.map(({ name, levelName, schoolName, schoolYear, joinedAt, leftAt, current }) => ({
        name,
        levelName,
        schoolName,
        schoolYear,
        joinedOn: toCalendarDate(joinedAt),
        leftOn: leftAt && toCalendarDate(leftAt),
        isCurrent: current,
      })),
    })
  })
}
