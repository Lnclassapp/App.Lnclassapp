import { TeacherMaterialsInput } from "@lnclass/domain/identity/dtos/teacher-materials-input"
import { ManageOwnMaterialsPolicy } from "@lnclass/domain/identity/policies/manage-own-materials-policy"
import { UpdateTeacherMaterials } from "@lnclass/domain/identity/use-cases/update-teacher-materials"
import { type EditProfileMaterialsModel, ProfileMaterialsBody, type ProfileMaterialsModel } from "#contracts/identity/profile-materials.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import { clientIp } from "#server/http/client.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { redirectTo, sendResult } from "#server/http/responses.ts"
import { ReferentialOptionsQuery } from "#server/infrastructure/catalog/queries/referential-options-query.ts"
import { TaxonomyRepository } from "#server/infrastructure/catalog/repositories/taxonomy-repository.ts"
import { TeacherMaterialRepository } from "#server/infrastructure/identity/repositories/teacher-material-repository.ts"
import { ownProfile, saved, selfDependencies } from "./own-profile.ts"

export default (router: Router): void => {
  const policy = new ManageOwnMaterialsPolicy()

  router.get("/api/profile/materials", signedIn(), (c) =>
    sendResult(c, policy.call({ actor: c.var.actor }), async (): Promise<ProfileMaterialsModel> => {
      const { materials } = await ownProfile(c.var.actor)
      return { materials: materials.map(({ slug, name, shortname }) => ({ slug, name, shortname })) }
    }),
  )

  router.get("/api/profile/materials/edit", signedIn(), (c) =>
    sendResult(c, policy.call({ actor: c.var.actor }), async (): Promise<EditProfileMaterialsModel> => {
      const { materials, schoolName } = await ownProfile(c.var.actor)
      const options = (await new ReferentialOptionsQuery().call()).materials.map(({ slug, name }) => ({ slug, name }))
      return { options, schoolName, values: { material_slugs: materials.map(({ slug }) => slug) } }
    }),
  )

  router.on(["PATCH", "PUT"], "/api/profile/materials", signedIn(), async (c) => {
    const { material_slugs: materialSlugs, screen } = await readJson(c, ProfileMaterialsBody)
    const dto = new TeacherMaterialsInput({ materialSlugs })
    const useCase = new UpdateTeacherMaterials({
      ...selfDependencies(),
      policy,
      teacherMaterials: new TeacherMaterialRepository(),
      taxonomy: new TaxonomyRepository(),
    })
    const result = await useCase.call({ actor: c.var.actor, dto, ip: clientIp(c) })
    return sendResult(
      c,
      result,
      () =>
        screen === "removal"
          ? redirectTo(c, "/profile/materials", { notice: t("identity.profile_materials.update.removed") })
          : saved(c, t("identity.profile_materials.update.updated")),
      { input: dto },
    )
  })
}
