import type { ClassroomCodeModel } from "#contracts/classroom/classroom-codes.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { rateLimit } from "#server/http/rate-limit.ts"
import { JoinCodePreviewQuery } from "#server/infrastructure/classroom/queries/join-code-preview-query.ts"
import { LINK_RATE_LIMIT } from "./class-picker.ts"

const refuse = (c: AppContext): Response => c.json({ failed: true, preview: null } satisfies ClassroomCodeModel, 429)

export default (router: Router): void => {
  // ADR code-de-classe §4.5 : le compteur de l'inscription, partagé ; au-delà, rien n'est révélé.
  router.get("/api/classroom-codes/:code", open(), rateLimit({ ...LINK_RATE_LIMIT, refuse }), async (c) => {
    const preview = await new JoinCodePreviewQuery().code({ code: c.req.param("code") })
    return c.json({ failed: false, preview } satisfies ClassroomCodeModel)
  })
}
