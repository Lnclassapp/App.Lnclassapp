import { squish } from "@lnclass/domain/shared/natural-key"
import { type DepartedStudentsModel, DepartedStudentsQueryParams } from "#contracts/school-admin/departed-students.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { DepartedStudentsQuery } from "#server/infrastructure/school/queries/departed-students-query.ts"
import { ownSchool } from "./base.ts"

/** « Anciens élèves » : leurs résultats obtenus dans l'établissement ; `q` cherche un nom. */
export default (router: Router): void => {
  router.get("/api/school-admin/students/departed", roles("school_admin"), ownSchool, async (c) => {
    const search = squish(readQuery(c, DepartedStudentsQueryParams).q)
    const { schoolName, students, truncated } = await new DepartedStudentsQuery().call({ schoolId: c.var.schoolId, search })
    return c.json({ schoolName, search, students, truncated } satisfies DepartedStudentsModel)
  })
}
