import type { Message } from "@lnclass/domain/communication/entities/message"
import { DismissPolicy } from "@lnclass/domain/communication/policies/dismiss-policy"
import { type DismissalDependencies, DismissMessage } from "@lnclass/domain/communication/use-cases/dismiss-message"
import { RestoreMessage } from "@lnclass/domain/communication/use-cases/restore-message"
import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { Result } from "@lnclass/domain/shared/result"
import type { DismissalReply } from "#contracts/communication/message-dismissals.ts"
import { t } from "#i18n/server.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { type Flash, sendResult } from "#server/http/responses.ts"
import { InboxQuery } from "#server/infrastructure/communication/queries/inbox-query.ts"
import { ReadableMessages } from "#server/infrastructure/communication/queries/readable-messages.ts"
import { DismissalRepository } from "#server/infrastructure/communication/repositories/dismissal-repository.ts"
import { MessageRepository } from "#server/infrastructure/communication/repositories/message-repository.ts"
import { announcementCard, announcementCarousel } from "./announcement-cards.ts"

const PATH = "/api/announcements/:public_id/dismissal"

export default (router: Router): void => {
  router.post(PATH, roles("student", "teacher"), async (c) => {
    const target = { actor: c.var.actor, publicId: c.req.param("public_id") }
    const flash = { kind: "info", title: t("communication.dismissal.title"), message: t("communication.dismissal.message") } as const
    return answer(c, target, await new DismissMessage(dependencies()).call(target), { flash })
  })
  router.delete(PATH, roles("student", "teacher"), async (c) => {
    const target = { actor: c.var.actor, publicId: c.req.param("public_id") }
    return answer(c, target, await new RestoreMessage(dependencies()).call(target))
  })
}

/** La carte et la bande de l'accueil, relues pour ce lecteur : la page se corrige sur place. Une annonce officielle dit son refus. */
async function answer(
  c: AppContext,
  { actor, publicId }: { actor: Actor; publicId: string },
  result: Result<Message>,
  said: Pick<DismissalReply, "flash"> = {},
): Promise<Response> {
  if (!result.ok && result.code === "forbidden") {
    const flash: Flash = { kind: "alert", message: t("communication.dismissal.refused") }
    return c.json({ error: "forbidden", flash }, 403)
  }
  return sendResult(c, result, async (): Promise<DismissalReply> => {
    const readable = new ReadableMessages()
    const reader = await readable.readerFor({ actor })
    const inbox = new InboxQuery({ readable })
    const now = systemClock.now()
    const card = await inbox.card({ reader, now, publicId })
    return { card: card && announcementCard(card), carousel: announcementCarousel(await inbox.carousel({ reader, now }), actor), ...said }
  })
}

const dependencies = (): DismissalDependencies => ({
  messages: new MessageRepository(),
  readable: new ReadableMessages(),
  dismissals: new DismissalRepository(),
  policy: new DismissPolicy(),
  clock: systemClock,
})
