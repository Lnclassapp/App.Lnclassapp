import { RecordOwnUsagePolicy } from "@lnclass/domain/analytics/policies/record-own-usage-policy"
import { RecordAnnouncementViews } from "@lnclass/domain/analytics/use-cases/record-announcement-views"
import { systemClock } from "@lnclass/domain/shared/clock"
import { type InboxModel, InboxQueryParams } from "#contracts/communication/inboxes.ts"
import { config } from "#server/config.ts"
import { readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { redirectTo } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { InboxQuery } from "#server/infrastructure/communication/queries/inbox-query.ts"
import { ReadableMessages } from "#server/infrastructure/communication/queries/readable-messages.ts"
import { announcementCard } from "./announcement-cards.ts"

export default (router: Router): void => {
  // « Reçues » : pour l'élève sans autre onglet, pour l'enseignant et la direction. L'équipe n'est jamais destinataire.
  router.get("/api/announcements", roles("student", "teacher", "school_admin", "team"), async (c) => {
    const { actor } = c.var
    if (actor.isTeam) return redirectTo(c, "/announcements/mine")

    const reader = await new ReadableMessages().readerFor({ actor })
    const asked = readQuery(c, InboxQueryParams).page ?? null
    const { cards, page, pages } = await new InboxQuery().page({ reader, now: systemClock.now(), page: asked })
    // La première ouverture de chaque annonce affichée ; un échec du journal n'empêche jamais la page.
    await recordViews().call({ actor, cards })
    const teacherAnnouncements = config().pilotFlags.teacherAnnouncementsEnabled
    return c.json({ cards: cards.map(announcementCard), page, pages, teacherAnnouncements } satisfies InboxModel)
  })
}

const recordViews = (): RecordAnnouncementViews =>
  new RecordAnnouncementViews({ eventLog: new EventLogRepository(), policy: new RecordOwnUsagePolicy(), clock: systemClock })
