import { databaseTransaction } from "@lnclass/db"
import { TeacherSchools } from "@lnclass/domain/school/entities/teacher-schools"
import { LeaveSchoolPolicy } from "@lnclass/domain/school/policies/leave-school-policy"
import { LeaveSchool } from "@lnclass/domain/school/use-cases/leave-school"
import { systemClock } from "@lnclass/domain/shared/clock"
import { failure, type Result } from "@lnclass/domain/shared/result"
import type { TeacherSchoolsModel } from "#contracts/school/teacher-schools.ts"
import { t } from "#i18n/server.ts"
import { queryParam } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { MINUTE_MS, rateLimit } from "#server/http/rate-limit.ts"
import { redirectTo, sendResult } from "#server/http/responses.ts"
import { AssignmentRepository } from "#server/infrastructure/classroom/repositories/assignment-repository.ts"
import { TeachingRepository } from "#server/infrastructure/classroom/repositories/teaching-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { TeacherSchoolsQuery } from "#server/infrastructure/school/queries/teacher-schools-query.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { schoolSearchModel } from "../classroom/school-search-field.ts"
import { joinSchool, schoolJoinInput } from "../identity/joins-school.ts"

const PATH = "/teachers/schools"

type PageOptions = { schoolPublicId?: string | null; schoolQ?: string | undefined; rateLimited?: boolean }
async function schoolsPage(c: AppContext, options: PageOptions = {}): Promise<TeacherSchoolsModel> {
  const { schoolPublicId = null, schoolQ, rateLimited = false } = options
  const { actor } = c.var
  const rows = actor ? await new TeacherSchoolsQuery().call({ teacherId: actor.userId, currentSchoolId: actor.schoolId }) : []
  const isClosed = rateLimited || rows.length >= TeacherSchools.MAX
  return {
    stage: "schools",
    schools: rows.map(({ publicId, name, sigle, current }) => ({ publicId, name, sigle, current })),
    search: isClosed ? null : await schoolSearchModel(schoolPublicId, schoolQ),
    rateLimited,
    errors: {},
  }
}
const refuse = async (c: AppContext): Promise<Response> => c.json(await schoolsPage(c, { rateLimited: true }), 429)
const limit = rateLimit({ to: 10, withinMs: MINUTE_MS, scope: "school/teacher_schools", refuse })

const isExplained = <T>(result: Result<T>): boolean => !result.ok && result.code === "forbidden" && Object.keys(result.errors).length > 0
/** Le plafond refusé par la policy se dit dans le formulaire, comme celui constaté sous verrou. */
const asFormError = <T>(result: Result<T>): Result<T> => (!result.ok && isExplained(result) ? failure("conflict", result.errors) : result)

export default (router: Router): void => {
  // Sans JavaScript, la recherche revient ici en GET.
  router.get(`/api${PATH}`, roles("teacher"), async (c) => c.json(await schoolsPage(c, { schoolQ: queryParam(c, "school_q") })))

  router.post(`/api${PATH}`, roles("teacher"), limit, async (c) => {
    const { actor, session } = c.var
    const dto = await schoolJoinInput(c)
    const result = asFormError(await joinSchool().call({ actor, dto, sessionId: session.id }))
    // La session passe sur le nouvel établissement ; l'enseignant y choisit ses classes.
    const joined = ({ name: school }: { name: string }) =>
      redirectTo(c, "/teachers/classrooms", { notice: t("school.teacher_schools.create.joined", { school }) })
    return sendResult(c, result, joined, {
      input: dto,
      ...(!result.ok && { extra: await schoolsPage(c, { schoolPublicId: dto.schoolPublicId }) }),
    })
  })

  router.delete(`/api${PATH}/:public_id`, roles("teacher"), async (c) => {
    const result = await new LeaveSchool({
      schools: new SchoolRepository(),
      teachings: new TeachingRepository(),
      assignments: new AssignmentRepository(),
      auditLog: new AuditLogRepository(),
      policy: new LeaveSchoolPolicy(),
      transaction: databaseTransaction,
      clock: systemClock,
    }).call({ actor: c.var.actor, schoolPublicId: c.req.param("public_id") })
    if (isExplained(result)) return redirectTo(c, PATH, { alert: t("school.teacher_schools.destroy.last_school") })
    return sendResult(c, result, ({ school }) =>
      redirectTo(c, PATH, { notice: t("school.teacher_schools.destroy.left", { school: school.name }) }),
    )
  })
}
