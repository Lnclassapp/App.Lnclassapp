import { databaseTransaction } from "@lnclass/db"
import { DeletionRequestInput } from "@lnclass/domain/identity/dtos/deletion-request-input"
import type { DeletionRequestStage } from "@lnclass/domain/identity/entities/deletion-request"
import { DeleteUserPolicy } from "@lnclass/domain/identity/policies/delete-user-policy"
import { CancelDeletionRequest } from "@lnclass/domain/identity/use-cases/cancel-deletion-request"
import { RecordDeletionRequest } from "@lnclass/domain/identity/use-cases/record-deletion-request"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import {
  type DeletionRequestBlockModel,
  DeletionRequestBody,
  type DeletionRequestsModel,
  type NewDeletionRequestModel,
  type PendingDeletionRequest,
} from "#contracts/teams/deletion-requests.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { flashOf, sendResult } from "#server/http/responses.ts"
import { PendingDeletionRequestsQuery } from "#server/infrastructure/identity/queries/pending-deletion-requests-query.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { DeletionRequestRepository } from "#server/infrastructure/identity/repositories/deletion-request-repository.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { deletableStudent } from "./deletable-student.ts"

export default (router: Router): void => {
  router.get("/api/teams/deletion-requests", team(), async (c) =>
    sendResult(c, new DeleteUserPolicy().call({ actor: c.var.actor }), async (): Promise<DeletionRequestsModel> => {
      const requests = await new PendingDeletionRequestsQuery().call()
      return {
        requests: requests.map((row) => ({
          publicId: row.publicId,
          displayName: row.displayName,
          contact: row.contact,
          ...pendingModel(row),
        })),
      }
    }),
  )

  router.get("/api/teams/accounts/:user_public_id/deletion-request/new", team(), async (c) => {
    const account = await deletableStudent(c)
    if (account instanceof Response) return account
    const { publicId, displayName, contact } = account
    return c.json({ publicId, displayName, contact, today: today() } satisfies NewDeletionRequestModel)
  })

  router.get("/api/teams/accounts/:user_public_id/deletion-request", team(), async (c) => {
    const account = await deletableStudent(c)
    if (account instanceof Response) return account
    const request = await new DeletionRequestRepository().pendingFor({ userId: account.id })
    return c.json({ request: request && pendingModel(request) } satisfies DeletionRequestBlockModel)
  })

  router.post("/api/teams/accounts/:user_public_id/deletion-request", team(), async (c) => {
    const account = await deletableStudent(c)
    if (account instanceof Response) return account
    const { requested_on } = await readJson(c, DeletionRequestBody)
    const input = new DeletionRequestInput({ requestedOn: requested_on })
    const result = await new RecordDeletionRequest(dependencies()).call({
      actor: c.var.actor,
      targetPublicId: account.publicId,
      dto: input,
    })
    const done = () => ({ flash: flashOf({ notice: t("teams.deletion_requests.create.done", { name: account.displayName }) }) })
    return sendResult(c, result, done, { input })
  })

  router.delete("/api/teams/accounts/:user_public_id/deletion-request", team(), async (c) => {
    const account = await deletableStudent(c)
    if (account instanceof Response) return account
    const result = await new CancelDeletionRequest(dependencies()).call({ actor: c.var.actor, targetPublicId: account.publicId })
    return sendResult(c, result, () => ({
      flash: flashOf({ notice: t("teams.deletion_requests.destroy.done", { name: account.displayName }) }),
    }))
  })
}

const today = () => toCalendarDate(systemClock.now())

type Pending = { requestedOn: CalendarDate; dueOn: CalendarDate; stage(today: CalendarDate): DeletionRequestStage }
const pendingModel = (request: Pending): PendingDeletionRequest => ({
  requestedOn: request.requestedOn,
  dueOn: request.dueOn,
  stage: request.stage(today()),
})

const dependencies = () => ({
  users: new UserRepository(),
  deletionRequests: new DeletionRequestRepository(),
  auditLog: new AuditLogRepository(),
  transaction: databaseTransaction,
  policy: new DeleteUserPolicy(),
  clock: systemClock,
})
