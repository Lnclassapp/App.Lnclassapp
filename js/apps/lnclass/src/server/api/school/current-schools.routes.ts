import { SwitchCurrentSchoolPolicy } from "@lnclass/domain/school/policies/switch-current-school-policy"
import { SwitchCurrentSchool } from "@lnclass/domain/school/use-cases/switch-current-school"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import { CurrentSchoolBody } from "#contracts/school/current-schools.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { HOME_PATHS } from "#server/http/paths.ts"
import { redirectTo } from "#server/http/responses.ts"
import { SessionRepository } from "#server/infrastructure/identity/repositories/session-repository.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"

/** « Passer à <établissement> » : la session de la requête change d'établissement courant. */
export default (router: Router): void => {
  router.patch("/api/teachers/current-school", roles("teacher"), async (c) => {
    const { school_public_id: sent } = await readJson(c, CurrentSchoolBody)
    const { actor, session } = c.var
    const result = await new SwitchCurrentSchool({
      schools: new SchoolRepository(),
      sessions: new SessionRepository(),
      policy: new SwitchCurrentSchoolPolicy(),
    }).call({ actor, sessionId: session.id, schoolPublicId: isBlank(sent ?? "") ? null : (sent ?? null) })
    // Un refus ramène aussi à l'accueil, et n'en dit pas plus.
    return result.ok
      ? redirectTo(c, HOME_PATHS.teacher_home, { notice: t("school.current_schools.update.done", { school: result.value.name }) })
      : redirectTo(c, HOME_PATHS.teacher_home, { alert: t("school.current_schools.update.refused") })
  })
}
