import { RecordUsagePolicy } from "@lnclass/domain/analytics/policies/record-usage-policy"
import { RecordOutboundShare } from "@lnclass/domain/analytics/use-cases/record-outbound-share"
import { systemClock } from "@lnclass/domain/shared/clock"
import { l, t } from "#i18n/server.ts"
import { baseUrl } from "#server/http/client.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { MINUTE_MS, perAccount, rateLimit } from "#server/http/rate-limit.ts"
import { redirectTo, sendResult } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { whatsappUrl } from "#web/lib/share.ts"
import { readFollowUp } from "./follow-up-access.ts"

/** « Relancer les N sur WhatsApp » : écrit reminder_sent, puis donne l'adresse. Aucune destination n'est lue de la requête. */
export default (router: Router): void => {
  router.post(
    "/api/classrooms/:classroom_public_id/assignments/:public_id/reminder",
    roles("teacher"),
    rateLimit({ to: 10, withinMs: MINUTE_MS, scope: "classroom/assignment_reminders", by: perAccount }),
    async (c) => {
      const { actor } = c.var
      const { classroom_public_id: classroomPublicId, public_id: publicId } = c.req.param()
      const access = await readFollowUp({ actor, classroomPublicId, publicId })
      if (!access.ok) return sendResult(c, access, () => ({}))

      const { classroom, followUp } = access
      const count = followUp.pendingStudents.length
      if (count === 0) return redirectTo(c, `/classrooms/${classroom.publicId}/assignments/${followUp.publicId}`)

      const share = new RecordOutboundShare({ eventLog: new EventLogRepository(), policy: new RecordUsagePolicy(), clock: systemClock })
      await share.reminder({ actor, assignmentId: followUp.id, count, classroomId: classroom.id })
      // Le devoir, l'échéance et le lien de l'exercice : jamais un nom d'élève.
      const texts = {
        classroom: classroom.name,
        exercise: followUp.exerciseTitle,
        link: `${baseUrl(c)}/exercises/${followUp.exercisePublicId}`,
      }
      const message = followUp.dueOn
        ? t("assessment.comprehension.remind.message", { ...texts, due: l(followUp.dueOn, "due_short") })
        : t("assessment.comprehension.remind.message_no_due", texts)
      return redirectTo(c, whatsappUrl(message))
    },
  )
}
