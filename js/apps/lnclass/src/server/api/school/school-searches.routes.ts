import { z } from "zod"
import type { SchoolSearchReply } from "#contracts/school/school-searches.ts"
import { toSearchResult } from "#server/api/classroom/school-search-field.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { MINUTE_MS, rateLimit } from "#server/http/rate-limit.ts"
import { SchoolSearchQuery } from "#server/infrastructure/school/queries/school-search-query.ts"

const Query = z.object({ q: z.string().default("") })

export default (router: Router): void => {
  // Une classe de 40 élèves derrière une même adresse cherche environ 6 fois chacun (ADR-0142 §4.3).
  router.get("/api/schools/search", open(), rateLimit({ to: 300, withinMs: MINUTE_MS, scope: "school/search" }), async (c) => {
    const result = await new SchoolSearchQuery().call({ term: readQuery(c, Query).q })
    return c.json({ result: toSearchResult(result) } satisfies SchoolSearchReply)
  })
}
