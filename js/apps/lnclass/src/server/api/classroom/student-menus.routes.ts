import type { StudentMenuModel } from "#contracts/classroom/student-menus.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"

export default (router: Router): void => {
  router.get("/api/students/menu", roles("student"), (c) => c.json<StudentMenuModel>({}))
}
