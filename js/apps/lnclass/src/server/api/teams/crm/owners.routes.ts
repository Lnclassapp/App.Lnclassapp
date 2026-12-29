import { databaseTransaction } from "@lnclass/db"
import { ManageCrmPolicy } from "@lnclass/domain/crm/policies/manage-crm-policy"
import { AssignOwner } from "@lnclass/domain/crm/use-cases/assign-owner"
import { systemClock } from "@lnclass/domain/shared/clock"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import { failure, type Result } from "@lnclass/domain/shared/result"
import { OwnerBody } from "#contracts/teams/crm/owners.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { flashOf, notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { AssignableMembersQuery } from "#server/infrastructure/crm/queries/assignable-members-query.ts"
import { AccountRepository } from "#server/infrastructure/crm/repositories/account-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { crmOnly } from "./base.ts"
import { findSchool } from "./school.ts"
import { sayConflict } from "./stages.routes.ts"

/** Un membre inconnu ou à qui rien ne se confie : le use case le refuse. */
const UNKNOWN_MEMBER = 0

export default (router: Router): void => {
  // Le formulaire est dans la fiche de l'école : son adresse y ramène.
  router.get("/api/teams/schools/:school_public_id/owner/edit", team(), crmOnly, async (c) => {
    const school = await findSchool(c.req.param("school_public_id"))
    return school ? redirectTo(c, `/teams/schools/${school.publicId}`) : notFound(c)
  })

  router.on(["PATCH", "PUT"], "/api/teams/schools/:school_public_id/owner", team(), crmOnly, async (c) => {
    const school = await findSchool(c.req.param("school_public_id"))
    if (!school) return notFound(c)
    const { owner_public_id } = await readJson(c, OwnerBody)
    const assignable = new AssignableMembersQuery()
    const owner = (await assignable.call()).find(({ publicId }) => publicId === owner_public_id)
    const result = await new AssignOwner({
      accounts: new AccountRepository(),
      auditLog: new AuditLogRepository(),
      transaction: databaseTransaction,
      policy: new ManageCrmPolicy(),
      assignable,
      clock: systemClock,
    }).call({ actor: c.var.actor, schoolId: school.id, ownerId: isBlank(owner_public_id) ? null : (owner?.userId ?? UNKNOWN_MEMBER) })
    const done = () => ({ flash: flashOf({ notice: t("teams.crm.owners.update.done") }) })
    return sendResult(c, sayConflict(renameOwnerError(result)), done, { modelKey: "owner_form" })
  })
}

/** Le use case parle d'ids, le formulaire de public_id. */
const renameOwnerError = <T>(result: Result<T>): Result<T> =>
  !result.ok && result.errors.owner_id ? failure(result.code, { owner_public_id: result.errors.owner_id }) : result
