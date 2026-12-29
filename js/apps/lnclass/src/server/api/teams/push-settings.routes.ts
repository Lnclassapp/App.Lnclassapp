import { ManagePushSettingsPolicy } from "@lnclass/domain/communication/policies/manage-push-settings-policy"
import { ViewPushSettingsPolicy } from "@lnclass/domain/communication/policies/view-push-settings-policy"
import type { PushSettingsModel } from "#contracts/teams/push-settings.ts"
import type { Router } from "#server/http/env.ts"
import { team } from "#server/http/guards.ts"
import { sendResult } from "#server/http/responses.ts"
import { pushSettings } from "./push-settings.ts"

export default (router: Router): void => {
  // Toute l'équipe lit la page ; seul un admin peut en changer une case.
  router.get("/api/teams/notifications", team(), (c) => {
    const { actor } = c.var
    return sendResult(c, new ViewPushSettingsPolicy().call({ actor }), async () => {
      const canManage = new ManagePushSettingsPolicy().call({ actor }).ok
      return { ...(await pushSettings()), canManage } satisfies PushSettingsModel
    })
  })
}
