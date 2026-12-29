import { ManageOwnPolicy } from "@lnclass/domain/communication/policies/manage-own-policy"
import { ArchiveMessage } from "@lnclass/domain/communication/use-cases/archive-message"
import { t } from "#i18n/server.ts"
import type { Router } from "#server/http/env.ts"
import { roles } from "#server/http/guards.ts"
import { redirectTo, sendResult } from "#server/http/responses.ts"
import { MessageRepository } from "#server/infrastructure/communication/repositories/message-repository.ts"

const MINE = "/announcements/mine"

export default (router: Router): void => {
  // Son auteur archive une annonce ; 404 pour tout autre.
  router.post("/api/announcements/:public_id/archive", roles("teacher", "school_admin", "team"), async (c) => {
    const archive = new ArchiveMessage({ messages: new MessageRepository(), policy: new ManageOwnPolicy() })
    const result = await archive.call({ actor: c.var.actor, publicId: c.req.param("public_id") })
    if (!result.ok && result.code === "conflict") return redirectTo(c, MINE, { alert: t("communication.message_archives.create.frozen") })
    return sendResult(c, result, () => redirectTo(c, MINE, { notice: t("communication.message_archives.create.archived") }))
  })
}
