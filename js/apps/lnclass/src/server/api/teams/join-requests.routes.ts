import { databaseTransaction } from "@lnclass/db"
import { ManageSchoolPolicy } from "@lnclass/domain/school/policies/manage-school-policy"
import { ReviewJoinRequest } from "@lnclass/domain/school/use-cases/review-join-request"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { Failure } from "@lnclass/domain/shared/result"
import { JoinRequestBody } from "#contracts/teams/join-requests.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { TeacherMaterialRepository } from "#server/infrastructure/identity/repositories/teacher-material-repository.ts"
import { JoinRequestsQuery } from "#server/infrastructure/school/queries/join-requests-query.ts"
import { JoinRequestRepository } from "#server/infrastructure/school/repositories/join-request-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { TeacherDepartureRepository } from "#server/infrastructure/school/repositories/teacher-departure-repository.ts"

const TEXTS = "teams.join_requests.update"
/** B-015 : pourquoi la demande n'est pas validée, quand ce n'est pas « déjà traitée ». */
const REASONS = ["already_attached", "school_inactive", "departure_open"]

const review = () =>
  new ReviewJoinRequest({
    joinRequests: new JoinRequestRepository(),
    auditLog: new AuditLogRepository(),
    policy: new ManageSchoolPolicy(),
    transaction: databaseTransaction,
    clock: systemClock,
    teacherMaterials: new TeacherMaterialRepository(),
    schools: new SchoolRepository(),
    departures: new TeacherDepartureRepository(),
    eventLog: new EventLogRepository(),
  })

const conflictReason = ({ errors }: Failure): string =>
  (errors.base ?? []).filter((entry) => typeof entry === "string").find((entry) => REASONS.includes(entry)) ?? "already_decided"

export default (router: Router): void => {
  // Une demande ne se décide que depuis la fiche de son établissement.
  router.on(["PATCH", "PUT"], "/api/teams/schools/:school_public_id/join-requests/:public_id", team(), async (c) => {
    const schoolPublicId = c.req.param("school_public_id")
    const publicId = c.req.param("public_id")
    if (!(await new JoinRequestsQuery().isInSchool({ publicId, schoolPublicId }))) return notFound(c)

    const { decision } = await readJson(c, JoinRequestBody)
    const result = await review().call({ actor: c.var.actor, publicId, decision })
    const back = `/teams/schools/${schoolPublicId}`
    if (!result.ok && result.code === "conflict") return redirectTo(c, back, { alert: t(`${TEXTS}.${conflictReason(result)}`) })
    // Une décision que l'écran ne propose pas : rien à expliquer.
    if (!result.ok && result.code === "invalid") return c.body(null, 422)
    return sendResult(c, result, ({ teacherName }) =>
      redirectTo(c, back, { notice: t(`${TEXTS}.${decision === "approve" ? "approved" : "rejected"}`, { name: teacherName }) }),
    )
  })
}
