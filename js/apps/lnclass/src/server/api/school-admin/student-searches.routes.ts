import { squish } from "@lnclass/domain/shared/natural-key"
import { type StudentSearchModel, StudentSearchQueryParams } from "#contracts/school-admin/student-searches.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { StudentSearchQuery } from "#server/infrastructure/school/queries/student-search-query.ts"
import { ownSchool } from "./base.ts"

const MAX_LENGTH = 80

/** « Chercher un élève » dans tout l'établissement ; moins de 3 lettres, aucune lecture des élèves. */
export default (router: Router): void => {
  router.get("/api/school-admin/students/search", roles("school_admin"), ownSchool, async (c) => {
    const search = [...squish(readQuery(c, StudentSearchQueryParams).q)].slice(0, MAX_LENGTH).join("")
    const rows = await new StudentSearchQuery().call({ schoolId: c.var.schoolId, term: search })
    return c.json({
      search,
      searchable: StudentSearchQuery.isSearchable(search),
      students: rows.slice(0, StudentSearchQuery.SHOWN),
      truncated: rows.length > StudentSearchQuery.SHOWN,
    } satisfies StudentSearchModel)
  })
}
