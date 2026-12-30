import { databaseTransaction } from "@lnclass/db"
import { Account } from "@lnclass/domain/crm/entities/account"
import { ManageCrmPolicy } from "@lnclass/domain/crm/policies/manage-crm-policy"
import { SetStage } from "@lnclass/domain/crm/use-cases/set-stage"
import { toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { failure, type Result } from "@lnclass/domain/shared/result"
import { StageBody, type StageModel } from "#contracts/teams/crm/stages.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { flashOf, notFound, sendResult } from "#server/http/responses.ts"
import { AssignableMembersQuery } from "#server/infrastructure/crm/queries/assignable-members-query.ts"
import { AccountRepository } from "#server/infrastructure/crm/repositories/account-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { crmOnly } from "./base.ts"
import { memberModel } from "./follow-ups.routes.ts"
import { findSchool, usageOf } from "./school.ts"

export default (router: Router): void => {
  router.get("/api/teams/schools/:school_public_id/stage", team(), crmOnly, async (c) => {
    const school = await findSchool(c.req.param("school_public_id"))
    if (!school) return notFound(c)
    const account = (await new AccountRepository().findBySchoolId({ schoolId: school.id })) ?? Account.blank(school.id)
    const usage = await usageOf(school.id)
    const members = await new AssignableMembersQuery().call()
    const owner = members.find(({ userId }) => userId === account.ownerId)
    return c.json({
      schoolPublicId: school.publicId,
      stage: usage.stage({ saved: account.stage, today: toCalendarDate(systemClock.now()) }),
      ownerName: owner?.name ?? null,
      ownerUnavailable: account.isOwned && !owner,
      members: members.map(memberModel),
      values: { stage: account.stage, lost_reason: account.lostReason, owner_public_id: owner?.publicId ?? "" },
    } satisfies StageModel)
  })

  router.on(["PATCH", "PUT"], "/api/teams/schools/:school_public_id/stage", team(), crmOnly, async (c) => {
    const school = await findSchool(c.req.param("school_public_id"))
    if (!school) return notFound(c)
    const { stage, lost_reason } = await readJson(c, StageBody)
    const result = await new SetStage({
      accounts: new AccountRepository(),
      auditLog: new AuditLogRepository(),
      transaction: databaseTransaction,
      policy: new ManageCrmPolicy(),
      clock: systemClock,
    }).call({ actor: c.var.actor, schoolId: school.id, stage, lostReason: lost_reason })
    const done = () => ({ flash: flashOf({ notice: t("teams.crm.stages.update.done") }) })
    return sendResult(c, sayConflict(result), done, { modelKey: "stage_form" })
  })
}

/** Deux premières écritures en même temps : la seconde est refusée, avec quoi faire. */
export const sayConflict = <T>(result: Result<T>): Result<T> =>
  !result.ok && result.code === "conflict" ? failure("conflict", { base: [t("teams.crm.stages.conflict")] }) : result
