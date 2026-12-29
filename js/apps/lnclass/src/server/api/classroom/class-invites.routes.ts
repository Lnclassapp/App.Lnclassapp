import { InviteClassmatesPolicy } from "@lnclass/domain/classroom/policies/invite-classmates-policy"
import { type ClassmatesInvitation, InviteClassmates } from "@lnclass/domain/classroom/use-cases/invite-classmates"
import { t } from "#i18n/server.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { redirectTo, sendResult } from "#server/http/responses.ts"
import { StudentHomeQuery } from "#server/infrastructure/classroom/queries/student-home-query.ts"
import { InviteCodeRepository } from "#server/infrastructure/classroom/repositories/invite-code-repository.ts"
import { whatsappUrl } from "#web/lib/share.ts"
import { joinUrl } from "./classroom-link.ts"

export default (router: Router): void => {
  // « Invite tes camarades » : le code de l'élève, puis WhatsApp avec le lien de sa classe.
  router.post("/api/students/class-invite", roles("student"), async (c) => {
    const { actor } = c.var
    const classroom = await new StudentHomeQuery().activeClassroom({ studentId: actor.userId })
    const invite = new InviteClassmates({ inviteCodes: new InviteCodeRepository(), policy: new InviteClassmatesPolicy() })
    const result = await invite.call({ actor, classroom })
    if (!result.ok && result.code === "not_found") return redirectTo(c, "/students")
    // Aucun code libre après 3 collisions : pas de formulaire où dire l'erreur.
    if (!result.ok && result.code === "unavailable") return c.body(null, 503)

    return sendResult(c, result, (invitation) => redirectTo(c, whatsappUrl(message(c, invitation))))
  })
}

/** Aucun nom d'élève dans le message : le code est opaque. */
const message = (c: AppContext, { classroomName, schoolName, linkToken, code }: ClassmatesInvitation): string =>
  t("classroom.class_invites.message", {
    classroom: classroomName,
    school: schoolName,
    link: `${joinUrl(c, linkToken)}?i=${encodeURIComponent(code)}`,
  })
