import { MaterialInput } from "@lnclass/domain/catalog/dtos/material-input"
import { CreateMaterial } from "@lnclass/domain/catalog/use-cases/create-material"
import { DeleteMaterial } from "@lnclass/domain/catalog/use-cases/delete-material"
import { UpdateMaterial } from "@lnclass/domain/catalog/use-cases/update-material"
import { type EditMaterialModel, MaterialBody, type MaterialsModel, type NewMaterialModel } from "#contracts/teams/materials.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { notFound, sendResult } from "#server/http/responses.ts"
import { MaterialsQuery } from "#server/infrastructure/catalog/queries/materials-query.ts"
import { done, refused, taxonomyDependencies } from "./taxonomy.ts"

export default (router: Router): void => {
  router.get("/api/teams/materials", team(), async (c) => c.json<MaterialsModel>({ materials: await new MaterialsQuery().call() }))

  router.get("/api/teams/materials/new", team(), (c) => c.json<NewMaterialModel>({ values: { name: "", shortname: "", category: null } }))

  router.post("/api/teams/materials", team(), async (c) => {
    const dto = new MaterialInput(await readJson(c, MaterialBody))
    const result = await new CreateMaterial(taxonomyDependencies()).call({ actor: c.var.actor, dto })
    return sendResult(c, result, () => done(c, t("teams.materials.create.done", { name: dto.name })), { input: dto })
  })

  router.get("/api/teams/materials/:slug/edit", team(), async (c) => {
    const material = await new MaterialsQuery().find({ slug: c.req.param("slug") })
    if (material === null) return notFound(c)
    const { slug, name, shortname, category } = material
    return c.json<EditMaterialModel>({ slug, values: { name, shortname, category } })
  })

  router.on(["PATCH", "PUT"], "/api/teams/materials/:slug", team(), async (c) => {
    const dto = new MaterialInput(await readJson(c, MaterialBody))
    const result = await new UpdateMaterial(taxonomyDependencies()).call({ actor: c.var.actor, slug: c.req.param("slug"), dto })
    return sendResult(c, result, () => done(c, t("teams.materials.update.done", { name: dto.name })), { input: dto })
  })

  /** Une matière utilisée est gardée : la raison est dite, rien n'est supprimé. */
  router.delete("/api/teams/materials/:slug", team(), async (c) => {
    const result = await new DeleteMaterial(taxonomyDependencies()).call({ actor: c.var.actor, slug: c.req.param("slug") })
    if (!result.ok && result.code === "conflict") return refused(c, t("teams.materials.destroy.referenced"))
    return sendResult(c, result, () => done(c, t("teams.materials.destroy.done")))
  })
}
