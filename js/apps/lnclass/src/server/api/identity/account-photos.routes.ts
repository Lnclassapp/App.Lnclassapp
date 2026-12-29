import { ReadUserPolicy } from "@lnclass/domain/identity/policies/read-user-policy"
import { ReadAccountPhoto } from "@lnclass/domain/identity/use-cases/read-account-photo"
import { orErrorPage } from "#server/api/shared/error-page.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { alsoAtRailsPath } from "#server/http/protection.ts"
import { sendResult } from "#server/http/responses.ts"
import { MembershipRepository } from "#server/infrastructure/classroom/repositories/membership-repository.ts"
import { TeachingRepository } from "#server/infrastructure/classroom/repositories/teaching-repository.ts"
import { ProfilePhotoStore } from "#server/infrastructure/identity/repositories/profile-photo-store.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"

export default (router: Router): void => {
  router.get("/api/accounts/:user_public_id/photo", signedIn(), alsoAtRailsPath(), async (c, next) => {
    const result = await new ReadAccountPhoto({
      users: new UserRepository(),
      memberships: new MembershipRepository(),
      teachings: new TeachingRepository(),
      photos: new ProfilePhotoStore(),
      policy: new ReadUserPolicy(),
    }).call({ actor: c.var.actor, targetPublicId: c.req.param("user_public_id") })
    const response = await sendResult(c, result, ({ contentType, data }) =>
      c.body(new Uint8Array(data), 200, {
        "Content-Type": contentType,
        "Content-Disposition": `inline; filename="photo"; filename*=UTF-8''photo`,
        // L'adresse porte la version du fichier (?v=) : une nouvelle photo change d'adresse, le cache peut durer.
        "Cache-Control": "max-age=86400, private",
      }),
    )
    return orErrorPage(c, next, response)
  })
}
