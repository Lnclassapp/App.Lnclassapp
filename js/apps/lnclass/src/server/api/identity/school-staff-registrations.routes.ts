import { databaseTransaction } from "@lnclass/db"
import { SchoolStaffRegistrationInput } from "@lnclass/domain/identity/dtos/school-staff-registration-input"
import { RegisterSchoolStaffPolicy } from "@lnclass/domain/identity/policies/register-school-staff-policy"
import { RegisterSchoolStaff } from "@lnclass/domain/identity/use-cases/register-school-staff"
import { systemClock } from "@lnclass/domain/shared/clock"
import { SchoolStaffRegistrationBody } from "#contracts/identity/school-staff-registrations.ts"
import { t } from "#i18n/server.ts"
import { secretDigestKey } from "#server/config.ts"
import { redirectToHome, startSession } from "#server/http/authentication.ts"
import { readJson } from "#server/http/body.ts"
import { clientIp, userAgent } from "#server/http/client.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { MINUTE_MS, rateLimit } from "#server/http/rate-limit.ts"
import { formRateLimited, redirectTo, sendResult } from "#server/http/responses.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { RegistrationRepository } from "#server/infrastructure/identity/repositories/registration-repository.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { StaffRepository } from "#server/infrastructure/school/repositories/staff-repository.ts"

const limit = rateLimit({ to: 5, withinMs: MINUTE_MS, scope: "identity/school_staff_registrations", refuse: formRateLimited })

export default (router: Router): void => {
  router.get("/api/school-staff-signup", open(), (c) => (c.var.session ? redirectToHome(c) : c.json({})))

  router.post("/api/school-staff-signup", open(), limit, async (c) => {
    const body = await readJson(c, SchoolStaffRegistrationBody)
    const { last_name: lastName = null, first_name: firstName = null, gender = null, contact = null } = body
    const { pin = null, pin_confirmation: pinConfirmation = null, school_code: schoolCode = null, position = null } = body
    const dto = new SchoolStaffRegistrationInput({ lastName, firstName, gender, contact, pin, pinConfirmation, schoolCode, position })
    const result = await new RegisterSchoolStaff({
      registrations: new RegistrationRepository(),
      schools: new SchoolRepository(),
      staffs: new StaffRepository(),
      sessions: new SessionRepository(),
      auditLog: new AuditLogRepository(),
      policy: new RegisterSchoolStaffPolicy(),
      transaction: databaseTransaction,
      digestKey: secretDigestKey(),
      clock: systemClock,
    }).call({ actor: c.var.actor, dto, ip: clientIp(c), userAgent: userAgent(c) })
    const registered = async ({ token }: { token: string }) => {
      await startSession(c, token)
      return redirectTo(c, "/school-admin/classrooms", { notice: t("identity.school_staff_registrations.create.created") })
    }
    return sendResult(c, result, registered, { input: dto })
  })
}
