import { RestoreSchoolStaffPolicy } from "@lnclass/domain/school/policies/restore-school-staff-policy"
import { RestoreSchoolStaff } from "@lnclass/domain/school/use-cases/restore-school-staff"
import { t } from "#i18n/server.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { flashOf } from "#server/http/responses.ts"
import { findStaff, refuseStaff, staffDependencies } from "./school-staff-block.ts"

const SCOPE = "teams.school_staff_restorations.create"

/** Restaurer une direction retirée depuis moins de 30 jours. */
export default (router: Router): void => {
  router.post("/api/teams/schools/:school_public_id/staff/:staff_member_public_id/restoration", team(), async (c) => {
    const found = await findStaff(c.req.param("school_public_id"), c.req.param("staff_member_public_id"))
    if (!found) return refuseStaff(c, "not_found")
    const useCase = new RestoreSchoolStaff({ ...staffDependencies(), policy: new RestoreSchoolStaffPolicy() })
    const result = await useCase.call({ actor: c.var.actor, targetPublicId: found.target.userPublicId })
    if (result.ok) return c.json({ flash: flashOf({ notice: t(`${SCOPE}.done`, { name: result.value.user?.displayName ?? "" }) }) })
    if (result.code !== "conflict") return refuseStaff(c, result.code)
    // 409 : le plafond des arrivées par le code, ou un autre chef d'établissement actif.
    const reason = result.errors["base"]?.[0] === "head_taken" ? "head_taken" : "cap_reached"
    return c.json({ flash: flashOf({ alert: t(`${SCOPE}.${reason}`) }) }, 409)
  })
}
