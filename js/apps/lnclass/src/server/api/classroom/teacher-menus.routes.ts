import type { TeacherMenuModel } from "#contracts/classroom/teacher-menus.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"

export default (router: Router): void => {
  router.get("/api/teachers/menu", roles("teacher"), (c) => c.json<TeacherMenuModel>({}))
}
