import { RecordUsagePolicy } from "@lnclass/domain/analytics/policies/record-usage-policy"
import { RecordOutboundShare } from "@lnclass/domain/analytics/use-cases/record-outbound-share"
import { ManageClassroomMembersPolicy } from "@lnclass/domain/classroom/policies/manage-classroom-members-policy"
import { systemClock } from "@lnclass/domain/shared/clock"
import { t } from "#i18n/server.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { notFound, redirectTo, sendResult } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { ClassroomHeaderQuery } from "#server/infrastructure/classroom/queries/classroom-header-query.ts"
import { whatsappUrl } from "#web/lib/share.ts"
import { joinUrl } from "./classroom-link.ts"

export default (router: Router): void => {
  // « Partager sur WhatsApp » : enregistrer puis rediriger. Le message et son adresse sont composés ici, jamais lus du navigateur.
  router.post("/api/classrooms/:public_id/link-shares", roles("teacher", "school_admin", "team"), async (c) => {
    const { actor } = c.var
    const classroom = await new ClassroomHeaderQuery().call({ publicId: c.req.param("public_id") })
    if (classroom?.status !== "active") return notFound(c)

    return sendResult(c, new ManageClassroomMembersPolicy().call({ actor, classroom }), async () => {
      const share = new RecordOutboundShare({ eventLog: new EventLogRepository(), policy: new RecordUsagePolicy(), clock: systemClock })
      await share.link({ actor, kind: "classroom", classroomId: classroom.id })
      const url = joinUrl(c, classroom.linkToken)
      return redirectTo(c, whatsappUrl(t("classroom.classrooms.link.whatsapp_message", { classroom: classroom.name, url })))
    })
  })
}
