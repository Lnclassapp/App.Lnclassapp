import type { Figure } from "@lnclass/domain/catalog/entities/figure"
import type { FigureModel } from "#contracts/assessment/exercise-sessions.ts"
import type { OfflineSheetModel } from "#contracts/assessment/offline-copies.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { notFound } from "#server/http/responses.ts"
import { redirectSubscriptionRequired } from "#server/http/visit-session.ts"
import { OfflinePackQuery } from "#server/infrastructure/assessment/queries/offline-pack-query.ts"
import { offlineAccess } from "./offline-access.ts"
import { playQuestion } from "./play-question.ts"

const figureModel = ({ kind, params, controls, description }: Figure): FigureModel => ({ kind, params, controls, description })

export default (router: Router): void => {
  router.get("/api/exercises/:public_id/offline_copy", roles("student"), async (c) => {
    const access = await offlineAccess(c, c.req.param("public_id"))
    if ("refusal" in access) return access.refusal
    const { publicId } = access.exercise
    if (access.isBlocked) return redirectSubscriptionRequired(c, { returnTo: `/exercises/${publicId}` })

    const sheet = await new OfflinePackQuery().sheet({ publicId })
    if (!sheet) return notFound(c)
    return c.json<OfflineSheetModel>({
      exercisePublicId: sheet.exercisePublicId,
      exerciseTitle: sheet.exerciseTitle,
      statement: sheet.statement ?? "",
      statementBlocks: Array.isArray(sheet.statementBlocks) ? sheet.statementBlocks : [],
      figure: sheet.figure && figureModel(sheet.figure),
      questions: sheet.questions.map(playQuestion),
    })
  })
}
