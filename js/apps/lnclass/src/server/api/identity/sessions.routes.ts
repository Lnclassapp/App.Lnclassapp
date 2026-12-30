import { t } from "#i18n/server.ts"
import { terminateSession } from "#server/http/authentication.ts"
import type { Router } from "#server/http/env.ts"
import { open, sessionOnly } from "#server/http/guards.ts"
import { SIGN_IN_PATH } from "#server/http/paths.ts"
import { numberEntryLimits } from "#server/http/rate-limit.ts"
import { redirectTo } from "#server/http/responses.ts"
import { signInEntry } from "./sign-in-entry.ts"

const entry = signInEntry({ path: SIGN_IN_PATH })

export default (router: Router): void => {
  router.get("/api/login", open(), entry.show)
  router.post("/api/session", open(), ...numberEntryLimits(entry.refuseTooMany), entry.submit)

  // Un compte de l'équipe sans second facteur peut aussi se déconnecter.
  router.delete("/api/session", sessionOnly(), async (c) => {
    await terminateSession(c)
    return redirectTo(c, "/", { notice: t("identity.sessions.destroy.signed_out") })
  })

  // Demandé en arrière-plan par la page d'arrivée. Jamais « storage », qui effacerait les files hors connexion d'autres comptes.
  // La session n'est pas touchée : une connexion peut être en cours.
  router.post("/api/session/cache", open(), (c) => c.body(null, 204, { "Clear-Site-Data": '"cache"' }))
}
