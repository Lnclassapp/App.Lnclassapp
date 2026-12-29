import { RecordUsagePolicy } from "@lnclass/domain/analytics/policies/record-usage-policy"
import { RecordOutboundShare } from "@lnclass/domain/analytics/use-cases/record-outbound-share"
import { systemClock } from "@lnclass/domain/shared/clock"
import { SchoolLinkShareQueryParams } from "#contracts/school-admin/school-link-shares.ts"
import { t } from "#i18n/server.ts"
import { inviteLink } from "#server/api/classroom/colleague-invitation.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { notFound, redirectTo } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { SchoolTeachersQuery } from "#server/infrastructure/school/queries/school-teachers-query.ts"
import { whatsappUrl } from "#web/lib/share.ts"
import { ownSchool, readOwnSchool } from "./base.ts"

/** « Partager sur WhatsApp » : enregistrer puis rediriger. Le message est composé ici ; du navigateur, il ne vient qu'un identifiant. */
export default (router: Router): void => {
  router.post("/api/school-admin/school/link-share", roles("school_admin"), ownSchool, async (c) => {
    const { actor, schoolId } = c.var
    const publicId = readQuery(c, SchoolLinkShareQueryParams).teacher
    const isNamed = publicId.trim() !== ""
    const teacher = isNamed ? await new SchoolTeachersQuery().teacher({ schoolId, publicId }) : null
    if (isNamed && teacher === null) return notFound(c)

    const school = await readOwnSchool(schoolId)
    const share = new RecordOutboundShare({ eventLog: new EventLogRepository(), policy: new RecordUsagePolicy(), clock: systemClock })
    await share.link({ actor, kind: "school" })
    const link = inviteLink(c, school.directionInviteToken)
    const text = teacher
      ? t("school_admin.classrooms.adoption.send_link_message", { first_name: teacher.firstName, link })
      : t("school_admin.schools.link.share_message", { school: school.name, link })
    return redirectTo(c, whatsappUrl(text))
  })
}
