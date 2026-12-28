import { StaffPositionInput } from "@lnclass/domain/school/dtos/staff-position-input"
import { SetStaffPositionPolicy } from "@lnclass/domain/school/policies/set-staff-position-policy"
import { SetStaffPosition } from "@lnclass/domain/school/use-cases/set-staff-position"
import { type EditStaffPositionModel, StaffPositionBody } from "#contracts/teams/school-staff-positions.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { flashOf, forbidden, notFound, sendResult } from "#server/http/responses.ts"
import { UserRepository } from "#server/infrastructure/identity/repositories/user-repository.ts"
import { findStaff, staffDependencies } from "./school-staff-block.ts"

const PATH = "/api/teams/schools/:school_public_id/staff/:staff_member_public_id/position"

/** Une direction encore active de l'établissement de l'adresse. */
async function findActive(schoolPublicId: string, publicId: string) {
  const found = await findStaff(schoolPublicId, publicId)
  return found && !found.target.isArchived ? found : null
}

/** « Changer la fonction ». La règle avant la cible : un membre refusé reçoit 403, que la direction existe ou non. */
export default (router: Router): void => {
  const policy = new SetStaffPositionPolicy()

  router.get(`${PATH}/edit`, team(), async (c) => {
    if (!policy.call({ actor: c.var.actor }).ok) return forbidden(c)
    const found = await findActive(c.req.param("school_public_id"), c.req.param("staff_member_public_id"))
    const user = found && (await new UserRepository().find({ id: found.target.userId }))
    if (!user) return notFound(c)
    const { school, target } = found
    return c.json({
      schoolPublicId: school.publicId,
      schoolType: school.schoolType,
      publicId: target.userPublicId,
      displayName: user.displayName,
      position: target.position,
    } satisfies EditStaffPositionModel)
  })

  router.on(["PATCH", "PUT"], PATH, team(), async (c) => {
    if (!policy.call({ actor: c.var.actor }).ok) return forbidden(c)
    const found = await findActive(c.req.param("school_public_id"), c.req.param("staff_member_public_id"))
    if (!found) return notFound(c)
    const input = new StaffPositionInput(await readJson(c, StaffPositionBody))
    const useCase = new SetStaffPosition({ ...staffDependencies(), policy })
    const result = await useCase.call({ actor: c.var.actor, targetPublicId: found.target.userPublicId, dto: input })
    const done = (name: string) => t("teams.school_staff_positions.update.done", { name })
    return sendResult(c, result, ({ user }) => ({ flash: flashOf({ notice: done(user?.displayName ?? "") }) }), { input })
  })
}
