import type { StudentSchoolModel } from "#contracts/school/student-schools.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { HOME_PATHS } from "#server/http/paths.ts"
import { redirectTo } from "#server/http/responses.ts"
import { StudentSchoolQuery } from "#server/infrastructure/school/queries/student-school-query.ts"

export default (router: Router): void => {
  // L'établissement vient du compte de la session, jamais d'un paramètre.
  router.get("/api/students/school", roles("student"), async (c) => {
    const school = await new StudentSchoolQuery().call({ studentId: c.var.actor.userId })
    return school ? c.json<StudentSchoolModel>(school) : redirectTo(c, HOME_PATHS.student_home)
  })
}
