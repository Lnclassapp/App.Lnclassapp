import { ForgetDeviceAccount } from "@lnclass/domain/identity/use-cases/forget-device-account"
import { t } from "#i18n/server.ts"
import { secretDigestKey } from "#server/config.ts"
import { clearKnownDeviceToken, knownDeviceToken } from "#server/http/authentication.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { SIGN_IN_PATH } from "#server/http/paths.ts"
import { redirectTo, sendResult } from "#server/http/responses.ts"
import { KnownDeviceRepository } from "#server/infrastructure/identity/repositories/known-device-repository.ts"

export default (router: Router): void => {
  // Seul le jeton de l'appareil agit, sur ses propres comptes ; un compte étranger ne change rien et ne se dit pas.
  router.delete("/api/known_device_accounts/:public_id", open(), async (c) => {
    const forget = new ForgetDeviceAccount({ devices: new KnownDeviceRepository(), digestKey: secretDigestKey() })
    const result = await forget.call({ token: knownDeviceToken(c), publicId: c.req.param("public_id") })
    return sendResult(c, result, (remaining) => {
      if (remaining === 0) clearKnownDeviceToken(c)
      return redirectTo(c, SIGN_IN_PATH, { notice: t("identity.known_device_accounts.destroy.forgotten") })
    })
  })
}
