import type { TeachingSelectionModel } from "#contracts/classroom/teaching-selections.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { TeachingSelectionQuery } from "#server/infrastructure/classroom/queries/teaching-selection-query.ts"
import { teacherScope } from "./teacher-scope.ts"

export default (router: Router): void => {
  router.get("/api/teachers/classrooms", roles("teacher"), async (c) => {
    const { schoolName, schoolSigle, onboarded, levels, declaredCount } = await new TeachingSelectionQuery().call(teacherScope(c.var.actor))
    return c.json<TeachingSelectionModel>({ schoolLabel: schoolSigle?.trim() || (schoolName ?? ""), onboarded, levels, declaredCount })
  })
}
