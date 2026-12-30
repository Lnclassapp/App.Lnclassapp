import type { Classroom } from "@lnclass/domain/classroom/entities/classroom"
import { ArchiveClassroom } from "@lnclass/domain/classroom/use-cases/archive-classroom"
import { RestoreClassroom } from "@lnclass/domain/classroom/use-cases/restore-classroom"
import type { Result } from "@lnclass/domain/shared/result"
import { t } from "#i18n/server.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { flashOf, notFound } from "#server/http/responses.ts"
import { SchoolRepository } from "#server/infrastructure/school/repositories/school-repository.ts"
import { refuseInPlace, structureDependencies } from "./structure.ts"

type Target = { schoolPublicId: string; classroomPublicId: string }

const PATH = "/teams/schools/:school_public_id/classroom-archivals/:public_id"

async function respond(c: AppContext, result: Result<Classroom>, action: "archive" | "restore", target: Target): Promise<Response> {
  const { schoolPublicId, classroomPublicId } = target
  if ((await new SchoolRepository().findByPublicId({ publicId: schoolPublicId })) === null) return notFound(c)
  if (!result.ok) return refuseInPlace(c, result, "teams.classroom_archivals.errors", "info")
  const flash = flashOf({ notice: t(`teams.classroom_archivals.${action}.done`, { name: result.value.name }) })
  if (action === "restore") return c.json({ flash })
  const undo = {
    label: t("teams.classroom_archivals.undo"),
    href: `/teams/schools/${schoolPublicId}/classroom-archivals/${classroomPublicId}/restore`,
    method: "patch",
  }
  return c.json({ flash: { ...flash, action: undo } })
}

export default (router: Router): void => {
  router.patch(`/api${PATH}/archive`, team(), async (c) => {
    const target = { schoolPublicId: c.req.param("school_public_id"), classroomPublicId: c.req.param("public_id") }
    const result = await new ArchiveClassroom(structureDependencies()).call({ actor: c.var.actor, ...target })
    return respond(c, result, "archive", target)
  })

  router.patch(`/api${PATH}/restore`, team(), async (c) => {
    const target = { schoolPublicId: c.req.param("school_public_id"), classroomPublicId: c.req.param("public_id") }
    const result = await new RestoreClassroom(structureDependencies()).call({ actor: c.var.actor, ...target })
    return respond(c, result, "restore", target)
  })
}
