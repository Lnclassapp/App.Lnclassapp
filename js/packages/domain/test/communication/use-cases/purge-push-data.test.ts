import { expect, test } from "vitest"
import type { PushApprovalRepositoryPort } from "../../../src/communication/ports/push-approval-repository-port.ts"
import type { PushDeliveryRepositoryPort } from "../../../src/communication/ports/push-delivery-repository-port.ts"
import type { PushMotiveSettingRepositoryPort } from "../../../src/communication/ports/push-motive-setting-repository-port.ts"
import type { PushSubscriptionRepositoryPort } from "../../../src/communication/ports/push-subscription-repository-port.ts"
import { PurgePushData } from "../../../src/communication/use-cases/purge-push-data.ts"
import { fixedClock } from "../../../src/shared/clock.ts"
import { DAY, partial, utc } from "../fakes.ts"

test("purge les abonnements de plus de 60 jours, les envois, validations et réglages passés de plus de 90 jours, et compte", async () => {
  const now = utc(2026, 11, 18, 5)
  const limits: Record<string, Date> = {}
  const purge = (name: string, count: number) => ({
    [name]: async ({ before }: { before: Date }) => {
      limits[`${name}:${count}`] = before
      return count
    },
  })
  const ago = (days: number) => new Date(now.getTime() - days * DAY)

  const result = await new PurgePushData({
    subscriptions: partial<PushSubscriptionRepositoryPort>(purge("deleteStale", 2)),
    deliveries: partial<PushDeliveryRepositoryPort>(purge("purgeBefore", 5)),
    approvals: partial<PushApprovalRepositoryPort>(purge("purgeBefore", 3)),
    settings: partial<PushMotiveSettingRepositoryPort>(purge("purgeChangesBefore", 4)),
    clock: fixedClock(now),
  }).call()

  expect(result).toEqual({ ok: true, value: { subscriptions: 2, deliveries: 5, approvals: 3, settingChanges: 4 } })
  expect(limits).toEqual({ "deleteStale:2": ago(60), "purgeBefore:5": ago(90), "purgeBefore:3": ago(90), "purgeChangesBefore:4": ago(90) })
})
