import { ClassroomInput } from "@lnclass/domain/classroom/dtos/classroom-input"
import { Classroom } from "@lnclass/domain/classroom/entities/classroom"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { ManageClassroomPolicy } from "@lnclass/domain/classroom/policies/manage-classroom-policy"
import { CreateClassroom } from "@lnclass/domain/classroom/use-cases/create-classroom"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { type NewSchoolClassroomModel, SchoolClassroomBody, type SchoolClassroomCreated } from "#contracts/teams/school-classrooms.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { flashOf, notFound, sendResult } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { ReferentialOptionsQuery } from "#server/infrastructure/catalog/queries/referential-options-query.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { SchoolsQuery } from "#server/infrastructure/school/queries/schools-query.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"

const schoolOf = (publicId: string) => new SchoolsQuery().find({ publicId })
const option = ({ slug, name }: { slug: string; name: string }) => ({ slug, name })

export default (router: Router): void => {
  router.get("/api/teams/schools/:school_public_id/classrooms/new", team(), async (c) => {
    const school = await schoolOf(c.req.param("school_public_id"))
    if (school === null) return notFound(c)
    const { levels, seriesByLevel } = await new ReferentialOptionsQuery().call()
    // Un collège n'a que les niveaux du premier cycle, comme à la génération.
    const offered = school.cycle === "first" ? levels.filter(({ cycle }) => cycle === "first") : levels
    return c.json<NewSchoolClassroomModel>({
      schoolPublicId: school.publicId,
      schoolName: school.name,
      schoolYear: SchoolYear.current(toCalendarDate(systemClock.now())),
      levels: offered.map(option),
      seriesGroups: offered.flatMap(({ id, name }) => {
        const series = seriesByLevel.get(id)
        return series ? [{ level: name, series: series.map(option) }] : []
      }),
      maxStudents: Classroom.MAX_STUDENTS,
    })
  })

  router.post("/api/teams/schools/:school_public_id/classrooms", team(), async (c) => {
    const school = await schoolOf(c.req.param("school_public_id"))
    if (school === null) return notFound(c)
    const body = await readJson(c, SchoolClassroomBody)
    const dto = new ClassroomInput({
      schoolPublicId: school.publicId,
      levelSlug: body.level_slug ?? null,
      seriesSlug: body.series_slug ?? null,
      name: body.name ?? null,
      ...(body.max_students !== undefined && { maxStudents: body.max_students }),
    })
    const create = new CreateClassroom({
      classrooms: new ClassroomRepository(),
      schools: new SchoolRepository(),
      taxonomy: new TaxonomyRepository(),
      policy: new ManageClassroomPolicy(),
      clock: systemClock,
      eventLog: new EventLogRepository(),
    })
    const result = await create.call({ actor: c.var.actor, dto })
    const created = ({ publicId, name }: Classroom) => ({
      ...({ publicId } satisfies SchoolClassroomCreated),
      flash: flashOf({ notice: t("teams.school_classrooms.create.created", { name }) }),
    })
    return sendResult(c, result, created, { input: dto })
  })
}
