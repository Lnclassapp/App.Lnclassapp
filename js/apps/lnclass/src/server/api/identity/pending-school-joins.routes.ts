import type { PendingAccountModel } from "#contracts/identity/pending-accounts.ts"
import { t } from "#i18n/server.ts"
import { redirectToHome } from "#server/http/authentication.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { MINUTE_MS, rateLimit } from "#server/http/rate-limit.ts"
import { forbidden, sendResult } from "#server/http/responses.ts"
import { type JoinRequestStatus, JoinRequestsQuery } from "#server/infrastructure/school/queries/join-requests-query.ts"
import { schoolSearchModel } from "../classroom/school-search-field.ts"
import { joinSchool, schoolJoinInput } from "./joins-school.ts"

type SchoolJoinModel = Extract<PendingAccountModel, { stage: "school_join" }>

const schoolOf = (request: JoinRequestStatus | null, status: "pending" | "rejected"): string | null =>
  request?.status === status ? request.schoolName : null

/** L'enseignant sans établissement cherche le sien ; sa demande refusée ou en attente reste dite au-dessus. */
export const schoolJoinModel = async (
  request: JoinRequestStatus | null,
  schoolPublicId: string | null,
  schoolQ?: string,
): Promise<SchoolJoinModel> => ({
  stage: "school_join",
  rejectedBy: schoolOf(request, "rejected"),
  pendingAt: schoolOf(request, "pending"),
  search: await schoolSearchModel(schoolPublicId, schoolQ),
  errors: {},
})
const requestOf = (c: AppContext) =>
  c.var.actor ? new JoinRequestsQuery().statusFor({ teacherId: c.var.actor.userId }) : Promise.resolve(null)

async function refuse(c: AppContext): Promise<Response> {
  const request = await requestOf(c)
  const model: SchoolJoinModel = {
    stage: "school_join",
    rejectedBy: schoolOf(request, "rejected"),
    pendingAt: schoolOf(request, "pending"),
    search: null,
    errors: {},
  }
  return c.json(model, 429)
}
const limit = rateLimit({ to: 10, withinMs: MINUTE_MS, scope: "identity/pending_school_joins", refuse })

export default (router: Router): void => {
  router.post("/api/account/pending/school", signedIn({ pending: true }), limit, async (c) => {
    const { actor } = c.var
    // Déjà rattaché, il ajoute un établissement depuis « Mes établissements ».
    if (actor.schoolId !== null) return forbidden(c)

    const dto = await schoolJoinInput(c)
    const result = await joinSchool().call({ actor, dto })
    const welcome = ({ name: school }: { name: string }) =>
      redirectToHome(c, { notice: t("identity.pending_school_joins.create.welcome", { school }) })
    return sendResult(c, result, welcome, {
      input: dto,
      ...(!result.ok && { extra: await schoolJoinModel(await requestOf(c), dto.schoolPublicId) }),
    })
  })
}
