import type { HelpModel } from "#contracts/communication/help.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"

export default (router: Router): void => {
  router.get("/api/aide", open(), (c) => {
    const { actor } = c.var
    // L'enseignant en attente d'école n'a pas de navigation (ADR-0063).
    return c.json<HelpModel>({ inShell: actor !== null && !(actor.role === "teacher" && actor.schoolId === null) })
  })
}
