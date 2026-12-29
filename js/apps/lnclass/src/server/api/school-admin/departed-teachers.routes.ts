import { ManageSchoolTeachersPolicy } from "@lnclass/domain/school/policies/manage-school-teachers-policy"
import type { DepartedTeachersModel } from "#contracts/school-admin/departed-teachers.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { DepartedTeachersQuery } from "#server/infrastructure/school/queries/departed-teachers-query.ts"
import { gestureAllowed, ownSchool, rankNote, readOwnSchool } from "./base.ts"
import { materialModel } from "./material-model.ts"

/** « Enseignants retirés » ; « Réintégrer » est montré si la policy des enseignants l'accorde. */
export default (router: Router): void => {
  router.get("/api/school-admin/teachers/departed", roles("school_admin"), ownSchool, async (c) => {
    const { actor, schoolId } = c.var
    const { schoolName, teachers } = await new DepartedTeachersQuery().call({ schoolId })
    const standing = { actor, school: await readOwnSchool(schoolId) }
    const manageable = gestureAllowed(new ManageSchoolTeachersPolicy(), standing)
    return c.json({
      schoolName,
      teachers: teachers.map(({ publicId, name, materials, detachedAt }) => ({
        publicId,
        name,
        materials: materials.map(materialModel),
        detachedAt,
      })),
      manageable,
      rankNote: rankNote(standing, { allowed: manageable, hideable: teachers.length > 0 }),
    } satisfies DepartedTeachersModel)
  })
}
