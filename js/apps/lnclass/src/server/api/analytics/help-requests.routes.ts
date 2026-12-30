import type { Actor } from "@lnclass/domain/identity/entities/actor"
import { HelpRequestBody } from "#contracts/analytics/help-requests.ts"
import { config } from "#server/config.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { signedIn } from "#server/http/guards.ts"
import { MINUTE_MS, perAccount, rateLimit } from "#server/http/rate-limit.ts"
import { redirectTo } from "#server/http/responses.ts"
import { ShellUserQuery } from "#server/infrastructure/identity/queries/shell-user-query.ts"
import { HELP_PATH } from "#web/lib/paths.ts"
import type { ShellUser } from "#web/lib/shell.ts"
import { supportContacts } from "#web/lib/support.ts"
import { behavior } from "./behavior.ts"

export default (router: Router): void => {
  router.post(
    "/api/analytics/help-requests",
    signedIn(),
    rateLimit({ to: 20, withinMs: MINUTE_MS, scope: "analytics/help_requests", by: perAccount }),
    async (c) => {
      const { screen } = await readJson(c, HelpRequestBody)
      const result = await behavior().helpRequested({ actor: c.var.actor, screen })
      if (!result.ok && result.code === "invalid") return c.body(null, 422)
      return redirectTo(c, await supportDestination(c.var.actor))
    },
  )
}

/** La destination est celle du serveur, jamais un paramètre : le WhatsApp du support et son message prêt, sinon la page d'aide. */
async function supportDestination(actor: Actor): Promise<string> {
  const contacts = supportContacts(config().support, await introduced(actor))
  return contacts.find(({ key }) => key === "whatsapp")?.href ?? HELP_PATH
}

/** Qui demande, pour le message prêt (UDR-0128). La photo n'y sert pas. */
async function introduced(actor: Actor): Promise<ShellUser | null> {
  const user = await new ShellUserQuery().call({ userId: actor.userId, currentSchoolId: actor.schoolId })
  if (!user) return null
  const { name, detail, publicId, about } = user
  const { classroom, material, school, sigle, materialNames } = about
  const gender = about.gender === "female" ? "female" : "male"
  return { name, detail, publicId, role: actor.role, avatarUrl: null, about: { gender, classroom, material, school, sigle, materialNames } }
}
