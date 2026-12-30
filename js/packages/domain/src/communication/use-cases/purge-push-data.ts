import type { Clock } from "../../shared/clock.ts"
import { type Result, success } from "../../shared/result.ts"
import type { PushApprovalRepositoryPort } from "../ports/push-approval-repository-port.ts"
import type { PushDeliveryRepositoryPort } from "../ports/push-delivery-repository-port.ts"
import type { PushMotiveSettingRepositoryPort } from "../ports/push-motive-setting-repository-port.ts"
import type { PushSubscriptionRepositoryPort } from "../ports/push-subscription-repository-port.ts"

const DAY_MS = 86_400_000
const SUBSCRIPTION_TTL_DAYS = 60
const DELIVERY_TTL_DAYS = 90

type Dependencies = {
  subscriptions: PushSubscriptionRepositoryPort
  deliveries: PushDeliveryRepositoryPort
  approvals: PushApprovalRepositoryPort
  settings: PushMotiveSettingRepositoryPort
  clock: Clock
}

export type PurgedPushData = {
  readonly subscriptions: number
  readonly deliveries: number
  readonly approvals: number
  readonly settingChanges: number
}

/** Supprime les abonnements sans envoi réussi depuis 60 jours ; les envois, validations et réglages passés de plus de 90 jours. Un job : ni acteur ni policy. */
export class PurgePushData {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  async call(): Promise<Result<PurgedPushData>> {
    const { subscriptions, deliveries, approvals, settings, clock } = this.#deps
    const now = clock.now().getTime()
    const before = new Date(now - DELIVERY_TTL_DAYS * DAY_MS)
    return success({
      subscriptions: await subscriptions.deleteStale({ before: new Date(now - SUBSCRIPTION_TTL_DAYS * DAY_MS) }),
      deliveries: await deliveries.purgeBefore({ before }),
      approvals: await approvals.purgeBefore({ before }),
      settingChanges: await settings.purgeChangesBefore({ before }),
    })
  }
}
