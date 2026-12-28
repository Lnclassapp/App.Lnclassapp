import { PurgePushData } from "@lnclass/domain/communication/use-cases/purge-push-data"
import { systemClock } from "@lnclass/domain/shared/clock"
import { log } from "#server/http/log.ts"
import { PushApprovalRepository } from "#server/infrastructure/communication/repositories/push-approval-repository.ts"
import { PushDeliveryRepository } from "#server/infrastructure/communication/repositories/push-delivery-repository.ts"
import { PushMotiveSettingRepository } from "#server/infrastructure/communication/repositories/push-motive-setting-repository.ts"
import { PushSubscriptionRepository } from "#server/infrastructure/communication/repositories/push-subscription-repository.ts"
import { defineJob } from "#server/jobs/runner.ts"

/** Chaque jour : abonnements sans envoi réussi depuis 60 jours ; envois, validations et réglages passés de plus de 90 jours. */
export default defineJob({
  name: "communication/purge_push_data",
  cron: "0 5 * * *",
  async perform() {
    const result = await new PurgePushData({
      subscriptions: new PushSubscriptionRepository(),
      deliveries: new PushDeliveryRepository(),
      approvals: new PushApprovalRepository(),
      settings: new PushMotiveSettingRepository(),
      clock: systemClock,
    }).call()
    if (!result.ok) throw new Error(`PurgePushData : ${result.code}`)
    // Zéro compris : une purge muette ne se distingue pas d'une purge qui ne tourne pas.
    log.info("push_data_purged", result.value)
    return result.value
  },
})
