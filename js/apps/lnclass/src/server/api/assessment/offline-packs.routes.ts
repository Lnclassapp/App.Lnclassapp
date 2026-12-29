import { isWriteFailure } from "@lnclass/db"
import type { OfflinePackModel } from "#contracts/assessment/offline-packs.ts"
import { behavior } from "#server/api/analytics/behavior.ts"
import { keys } from "#server/config.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { MINUTE_MS, perAccount, rateLimit } from "#server/http/rate-limit.ts"
import { notFound } from "#server/http/responses.ts"
import { OfflinePackQuery } from "#server/infrastructure/assessment/queries/offline-pack-query.ts"
import { OfflinePackDeliveryRepository } from "#server/infrastructure/assessment/repositories/offline-pack-delivery-repository.ts"
import { OfflinePackSigner } from "#server/infrastructure/assessment/repositories/offline-pack-signer.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { offlineAccess } from "./offline-access.ts"

export default (router: Router): void => {
  router.get(
    "/api/exercises/:public_id/offline_pack",
    roles("student"),
    rateLimit({ to: 30, withinMs: MINUTE_MS, scope: "assessment/offline_packs", by: perAccount }),
    async (c) => {
      const { actor } = c.var
      const access = await offlineAccess(c, c.req.param("public_id"))
      if ("refusal" in access) return access.refusal
      if (access.isBlocked) return c.json({ error: "payment_required" }, 402)

      const pack = await new OfflinePackQuery().call({ publicId: access.exercise.publicId })
      if (!pack) return notFound(c)
      const { exerciseId, digest } = pack
      const issuedAt = new Date(Math.floor(Date.now() / 1000) * 1000)
      // Sans trace de la remise, pas de corrigé : la marque « corrigé reçu » de l'enseignant en dépend. L'appareil réessaiera.
      if (!(await recordDelivery({ studentId: actor.userId, exerciseId, at: issuedAt }))) return c.json({ error: "unavailable" }, 503)
      await behavior().offlineCopyDownloaded({ actor, exerciseId })

      const token = await new OfflinePackSigner({ keys: keys() }).sign({ studentId: actor.userId, exerciseId, digest, issuedAt })
      c.header("Cache-Control", "no-store")
      return c.json<OfflinePackModel>({
        exercise_public_id: pack.exercisePublicId,
        title: pack.title,
        digest,
        issued_at: issuedAt.toISOString().replace(".000Z", "Z"),
        token,
        questions: pack.questions.map((question, index) => ({ ...question, kind: question.kind ?? "", id: index + 1 })),
      })
    },
  )
}

async function recordDelivery(delivery: { studentId: number; exerciseId: number; at: Date }): Promise<boolean> {
  try {
    await new OfflinePackDeliveryRepository().record(delivery)
    return true
  } catch (error) {
    if (!isWriteFailure(error)) throw error
    const context = { exercise_id: delivery.exerciseId, student_id: delivery.studentId }
    errorReporter.report(error, { handled: true, severity: "warning", source: "application", context })
    return false
  }
}
