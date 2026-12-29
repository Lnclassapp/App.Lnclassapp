import { DeliverPushNotifications } from "@lnclass/domain/communication/use-cases/deliver-push-notifications"
import { systemClock } from "@lnclass/domain/shared/clock"
import { t } from "#i18n/server.ts"
import { config } from "#server/config.ts"
import { log } from "#server/http/log.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { WebPushGateway } from "#server/infrastructure/communication/gateways/web-push-gateway.ts"
import { withPushPassLock } from "#server/infrastructure/communication/push-pass-lock.ts"
import { PushCandidates } from "#server/infrastructure/communication/queries/push-candidates.ts"
import { PushDeliveryRepository } from "#server/infrastructure/communication/repositories/push-delivery-repository.ts"
import { PushMotiveSettingRepository } from "#server/infrastructure/communication/repositories/push-motive-setting-repository.ts"
import { PushPreferenceRepository } from "#server/infrastructure/communication/repositories/push-preference-repository.ts"
import { PushSubscriptionRepository } from "#server/infrastructure/communication/repositories/push-subscription-repository.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { defineJob } from "#server/jobs/runner.ts"

const logger = {
  info: (message: string) => log.info("push_delivery", { message }),
  warn: (message: string) => log.warn("push_delivery", { message }),
  error: (message: string) => log.error("push_delivery", { message }),
}

const pass = () =>
  new DeliverPushNotifications({
    candidates: new PushCandidates(),
    subscriptions: new PushSubscriptionRepository(),
    preferences: new PushPreferenceRepository(),
    deliveries: new PushDeliveryRepository(),
    gateway: new WebPushGateway({ vapidKeys: () => config().push, logger }),
    clock: systemClock,
    // Faux par défaut : les abonnements s'enregistrent, les envois sont notés « disabled ».
    deliveryEnabled: config().push.deliveryEnabled,
    settings: new PushMotiveSettingRepository(),
    eventLog: new EventLogRepository(),
    reporter: errorReporter,
    logger,
    translate: t,
  })

/** Un passage d'envoi des notifications aux élèves : toutes les 15 minutes, et dès un événement (PushPass). */
export default defineJob({
  name: "communication/deliver_push_notifications",
  cron: "*/15 * * * *",
  // Deux passages en parallèle enverraient deux fois la même notification.
  exclusive: true,
  // Après un arrêt brutal, le passage suivant part au bout de 10 minutes, pas d'une heure.
  expireInSeconds: 600,
  async perform() {
    const result = await withPushPassLock(() => pass().call())
    if (result === null) {
      log.info("push_pass_skipped", { reason: "un autre passage est en cours" })
      return {}
    }
    if (!result.ok) throw new Error(`DeliverPushNotifications : ${result.code}`)
    const tally = result.value
    // Vide compris : un passage muet ne se distingue pas d'un passage qui ne tourne pas.
    log.info("push_notifications", { byStatus: tally })
    if (tally.not_configured) log.warn("push_vapid_missing", { students: tally.not_configured })
    return tally
  },
})
