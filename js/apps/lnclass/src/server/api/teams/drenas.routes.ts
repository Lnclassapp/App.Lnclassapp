import { databaseTransaction } from "@lnclass/db"
import { DrenaInput } from "@lnclass/domain/school/dtos/drena-input"
import { ManageSchoolPolicy } from "@lnclass/domain/school/policies/manage-school-policy"
import { CreateDrena } from "@lnclass/domain/school/use-cases/create-drena"
import { DeleteDrena } from "@lnclass/domain/school/use-cases/delete-drena"
import { UpdateDrena } from "@lnclass/domain/school/use-cases/update-drena"
import { systemClock } from "@lnclass/domain/shared/clock"
import { DrenaBody, type DrenaDeletionModel, type DrenasModel, type EditDrenaModel } from "#contracts/teams/drenas.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { notFound, sendResult } from "#server/http/responses.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"
import { DrenasQuery } from "#server/infrastructure/school/queries/drenas-query.ts"
import { DrenaRepository } from "#server/infrastructure/school/repositories/drena-repository.ts"
import { done, refused } from "./taxonomy.ts"

const dependencies = () => ({
  drenas: new DrenaRepository(),
  auditLog: new AuditLogRepository(),
  transaction: databaseTransaction,
  policy: new ManageSchoolPolicy(),
  clock: systemClock,
})
const drenaOf = (publicId: string) => new DrenasQuery().find({ publicId })

export default (router: Router): void => {
  router.get("/api/teams/drenas", team(), async (c) => c.json<DrenasModel>({ drenas: await new DrenasQuery().call() }))

  // La fenêtre de création ne lit rien ; la route garde l'adresse à l'équipe.
  router.get("/api/teams/drenas/new", team(), (c) => c.json({}))

  router.post("/api/teams/drenas", team(), async (c) => {
    const dto = new DrenaInput(await readJson(c, DrenaBody))
    const result = await new CreateDrena(dependencies()).call({ actor: c.var.actor, dto })
    return sendResult(c, result, ({ name }) => done(c, t("teams.drenas.create.created", { name })), { input: dto })
  })

  router.get("/api/teams/drenas/:public_id/edit", team(), async (c) => {
    const drena = await drenaOf(c.req.param("public_id"))
    if (drena === null) return notFound(c)
    const { publicId, slug, name } = drena
    return c.json<EditDrenaModel>({ publicId, slug, values: { name } })
  })

  router.on(["PATCH", "PUT"], "/api/teams/drenas/:public_id", team(), async (c) => {
    const publicId = c.req.param("public_id")
    if ((await drenaOf(publicId)) === null) return notFound(c)
    const dto = new DrenaInput(await readJson(c, DrenaBody))
    const result = await new UpdateDrena(dependencies()).call({ actor: c.var.actor, publicId, dto })
    return sendResult(c, result, ({ name }) => done(c, t("teams.drenas.update.updated", { name })), { input: dto })
  })

  router.get("/api/teams/drenas/:public_id/deletion", team(), async (c) => {
    const drena = await drenaOf(c.req.param("public_id"))
    return drena === null ? notFound(c) : c.json<DrenaDeletionModel>({ publicId: drena.publicId, name: drena.name })
  })

  // Refusée tant que la DRENA a des établissements, avec leur nombre.
  router.delete("/api/teams/drenas/:public_id", team(), async (c) => {
    const publicId = c.req.param("public_id")
    const result = await new DeleteDrena(dependencies()).call({ actor: c.var.actor, publicId })
    if (!result.ok && result.code === "conflict") {
      const drena = await drenaOf(publicId)
      if (drena === null) return notFound(c)
      return refused(c, t("teams.drenas.destroy.has_schools", { name: drena.name, count: drena.schoolsCount }))
    }
    return sendResult(c, result, ({ name }) => done(c, t("teams.drenas.destroy.deleted", { name })))
  })
}
