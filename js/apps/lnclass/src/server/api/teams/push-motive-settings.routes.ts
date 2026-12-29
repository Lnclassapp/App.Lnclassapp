import { ManagePushSettingsPolicy } from "@lnclass/domain/communication/policies/manage-push-settings-policy"
import { UpdatePushMotiveSetting } from "@lnclass/domain/communication/use-cases/update-push-motive-setting"
import { systemClock } from "@lnclass/domain/shared/clock"
import { PushMotiveSettingBody, type PushMotiveSettingReply } from "#contracts/teams/push-motive-settings.ts"
import { t } from "#i18n/server.ts"
import { readJson } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { PushMotiveSettingRepository } from "#server/infrastructure/communication/repositories/push-motive-setting-repository.ts"
import { pushSettings } from "./push-settings.ts"

/** ActiveModel::Type::Boolean, pour un texte seulement : un tableau ou un objet forgé décoche. */
const NOT_TRUE: readonly unknown[] = ["", "0", "f", "F", "false", "FALSE", "off", "OFF"]
const isTicked = (value: unknown): boolean => typeof value === "string" && !NOT_TRUE.includes(value)

export default (router: Router): void => {
  router.patch("/api/teams/notifications/motives/:motive", team(), async (c) => {
    const { automatic } = await readJson(c, PushMotiveSettingBody)
    const motive = c.req.param("motive")
    const update = new UpdatePushMotiveSetting({
      settings: new PushMotiveSettingRepository(),
      policy: new ManagePushSettingsPolicy(),
      clock: systemClock,
    })
    const result = await update.call({ actor: c.var.actor, motive, automatic: isTicked(automatic) })
    const { modes, history } = await pushSettings()
    const mode = modes.find((candidate) => candidate.motive === motive)
    const row = mode && { mode }
    if (result.ok) {
      const flash = { kind: "notice", message: t("teams.push_motive_settings.update.saved") } as const
      return c.json({ ...row, history, flash } satisfies PushMotiveSettingReply)
    }
    // Droit refusé ou motif forgé : rien n'est écrit, un message le dit, la ligne revient à l'état du serveur.
    const flash = { kind: "alert", message: t("teams.push_motive_settings.update.failed") } as const
    return c.json({ ...row, flash } satisfies PushMotiveSettingReply, result.code === "forbidden" ? 403 : 422)
  })
}
