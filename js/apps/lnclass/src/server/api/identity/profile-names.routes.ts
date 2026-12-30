import { PersonNameInput } from "@lnclass/domain/identity/dtos/person-name-input"
import { UpdateOwnName } from "@lnclass/domain/identity/use-cases/update-own-name"
import { type EditProfileNameModel, ProfileNameBody } from "#contracts/identity/profile-names.ts"
import { readJson } from "#server/http/body.ts"
import { clientIp } from "#server/http/client.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { sendResult } from "#server/http/responses.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { ownProfile, ownUser, saved, selfDependencies, toneOf } from "./own-profile.ts"

export default (router: Router): void => {
  router.get("/api/profile/name/edit", signedIn(), async (c) => {
    const { lastName, firstName } = await ownProfile(c.var.actor)
    return c.json<EditProfileNameModel>({ values: { last_name: lastName, first_name: firstName } })
  })

  router.on(["PATCH", "PUT"], "/api/profile/name", signedIn(), async (c) => {
    const { actor } = c.var
    const { last_name: lastName = null, first_name: firstName = null } = await readJson(c, ProfileNameBody)
    const dto = new PersonNameInput({ lastName, firstName })
    const useCase = new UpdateOwnName({ ...selfDependencies(), users: new UserRepository() })
    const result = await useCase.call({ actor, user: await ownUser(actor), dto, ip: clientIp(c) })
    return sendResult(c, result, () => saved(c, toneOf(actor, "identity.profile_names.update.updated")), { input: dto })
  })
}
