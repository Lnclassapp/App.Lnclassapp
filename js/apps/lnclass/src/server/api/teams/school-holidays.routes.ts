import { databaseTransaction } from "@lnclass/db"
import { SchoolHolidayInput } from "@lnclass/domain/school/dtos/school-holiday-input"
import type { SchoolHoliday } from "@lnclass/domain/school/entities/school-holiday"
import { ManageSchoolHolidaysPolicy } from "@lnclass/domain/school/policies/manage-school-holidays-policy"
import { AddSchoolHoliday } from "@lnclass/domain/school/use-cases/add-school-holiday"
import { RemoveSchoolHoliday } from "@lnclass/domain/school/use-cases/remove-school-holiday"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { Result } from "@lnclass/domain/shared/result"
import { SchoolHolidayBody } from "#contracts/teams/school-holidays.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { SchoolHolidayRepository } from "#server/infrastructure/school/repositories/school-holiday-repository.ts"

const dependencies = () => ({
  holidays: new SchoolHolidayRepository(),
  auditLog: new AuditLogRepository(),
  transaction: databaseTransaction,
  policy: new ManageSchoolHolidaysPolicy(),
  clock: systemClock,
})

/** Succès : retour au référentiel, sur sa section. Un refus de droit se lit « introuvable ». */
const reply = (c: AppContext, result: Result<SchoolHoliday>, message: string, input?: SchoolHolidayInput) =>
  !result.ok && result.code === "forbidden"
    ? notFound(c)
    : sendResult(c, result, ({ label }) => redirectTo(c, "/teams/referential#vacances", { notice: t(message, { label }) }), {
        ...(input && { input }),
      })

/** Un compte hors équipe ne reçoit pas de preuve que l'écran existe : 404, pas 403 ; d'où signedIn() et non team(). */
export default (router: Router): void => {
  router.post("/api/teams/referential/holidays", signedIn(), async (c) => {
    const { actor } = c.var
    if (!actor.isTeam) return notFound(c)
    const { starts_on: startsOn, ends_on: endsOn, label } = await readJson(c, SchoolHolidayBody)
    const dto = new SchoolHolidayInput({ startsOn, endsOn, label })
    return reply(c, await new AddSchoolHoliday(dependencies()).call({ actor, dto }), "teams.school_holidays.create.added", dto)
  })

  router.delete("/api/teams/referential/holidays/:public_id", signedIn(), async (c) => {
    const { actor } = c.var
    if (!actor.isTeam) return notFound(c)
    const result = await new RemoveSchoolHoliday(dependencies()).call({ actor, publicId: c.req.param("public_id") })
    return reply(c, result, "teams.school_holidays.destroy.removed")
  })
}
