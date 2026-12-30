import { transaction } from "@lnclass/db"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { config, configure } from "#server/config.ts"
import { requestHqPass } from "#server/infrastructure/analytics/gateways/hq-pass.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { setQueue } from "#server/jobs/runner.ts"
import { withDatabase } from "../../support/index.ts"

withDatabase()

const TASK = "analytics/send_facts_to_hq"
const enqueue = vi.fn(async (..._sent: unknown[]) => true)
beforeEach(() => {
  configure({ ...config(), hq: { url: "https://hq.test", secret: "s".repeat(32) } })
  setQueue({ enqueue })
})
afterEach(() => {
  setQueue(null)
  configure(null)
  vi.restoreAllMocks()
  enqueue.mockReset().mockResolvedValue(true)
})

it("demande un envoi groupé, une clé par sorte de passage, le complet d'abord", () => {
  requestHqPass("events")
  requestHqPass("full")
  expect(enqueue.mock.calls).toEqual([
    [TASK, { only: "events" }, { group: { key: "events", seconds: 30, delay: 65 }, priority: 0 }],
    [TASK, {}, { group: { key: "full", seconds: 30, delay: 65 }, priority: 1 }],
  ])
})

it("sans HQ, ne demande rien", () => {
  configure({ ...config(), hq: null })
  requestHqPass("full")
  expect(enqueue).not.toHaveBeenCalled()
})

it("part au commit seulement ; une transaction annulée ne demande rien", async () => {
  await transaction(async () => {
    requestHqPass("events")
    expect(enqueue).not.toHaveBeenCalled()
  })
  expect(enqueue).toHaveBeenCalledOnce()
  const cancelled = transaction(async () => {
    requestHqPass("events")
    throw new Error("annulée")
  })
  await expect(cancelled).rejects.toThrow("annulée")
  expect(enqueue).toHaveBeenCalledOnce()
})

it("n'est pas attendu : l'action se termine même si la file ne répond pas", async () => {
  enqueue.mockReturnValue(new Promise(() => {}))
  expect(
    await transaction(async () => {
      requestHqPass("events")
      return "fait"
    }),
  ).toBe("fait")
  expect(enqueue).toHaveBeenCalledOnce()
})

it("une file en panne est signalée, et l'action réussit", async () => {
  const report = vi.spyOn(errorReporter, "report").mockImplementation(() => {})
  const error = new Error("file indisponible")
  enqueue.mockRejectedValue(error)
  await transaction(async () => requestHqPass("full"))
  await vi.waitFor(() => expect(report).toHaveBeenCalledExactlyOnceWith(error, { handled: true, context: { port: "HqPass" } }))
})
