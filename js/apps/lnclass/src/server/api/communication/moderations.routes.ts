import { systemClock } from "@lnclass/domain/shared/clock"
import { squish } from "@lnclass/domain/shared/natural-key"
import { type ModerationModel, ModerationQueryParams } from "#contracts/communication/moderations.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { ModerationQuery } from "#server/infrastructure/communication/queries/moderation-query.ts"
import { announcementCard } from "./announcement-cards.ts"

export default (router: Router): void => {
  // « Enseignants » pour la direction, « Toutes » pour l'équipe, qui seule cherche par établissement.
  router.get("/api/announcements/moderation", roles("school_admin", "team"), async (c) => {
    const { actor } = c.var
    const asked = readQuery(c, ModerationQueryParams)
    const q = actor.isTeam ? squish(asked.q ?? "") : ""
    const { rows, page, pages } = await new ModerationQuery().page({ actor, q, page: asked.page ?? null, now: systemClock.now() })
    return c.json({
      rows: rows.map(({ card, at, ...row }) => ({ ...row, card: announcementCard(card), at: at.toISOString() })),
      q,
      page,
      pages,
    } satisfies ModerationModel)
  })
}
