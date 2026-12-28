import { GrowthQueryParams } from "#contracts/teams/growth.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { notFound, redirectTo } from "#server/http/responses.ts"

const DASHBOARD = "/teams/dashboard"
const PERIODS = new Map([
  ["7", "7d"],
  ["30", "30d"],
  ["90", "90d"],
])

export default (router: Router): void => {
  // Hors de l'équipe, 404 et non 403 (render_forbidden = render_not_found) : le rôle se vérifie donc ici.
  router.get("/api/teams/growth", signedIn(), (c) => {
    if (!c.var.actor.isTeam) return notFound(c)
    const period = PERIODS.get(readQuery(c, GrowthQueryParams).period ?? "")
    return redirectTo(c, period ? `${DASHBOARD}?period=${period}` : DASHBOARD)
  })
}
