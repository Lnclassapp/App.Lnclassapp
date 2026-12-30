import { transaction } from "@lnclass/db"
import { expect, test, vi } from "vitest"
import { PushPass } from "#server/infrastructure/communication/gateways/push-pass.ts"
import { testDatabase } from "../repositories/support.ts"

testDatabase()

const setup = (enqueue = vi.fn(() => Promise.resolve())) => {
  const report = vi.fn()
  return { enqueue, report, pass: new PushPass({ enqueue, errorReporter: { report } }) }
}

test("enfile un passage d'envoi", async () => {
  const { enqueue, pass } = setup()
  expect(await pass.request()).toBeUndefined()
  expect(enqueue).toHaveBeenCalledTimes(1)
})

test("dans une transaction, enfilé au commit seulement ; une transaction annulée n'enfile rien", async () => {
  const { enqueue, pass } = setup()
  await transaction(async () => {
    await pass.request()
    expect(enqueue).not.toHaveBeenCalled()
  })
  expect(enqueue).toHaveBeenCalledTimes(1)

  const cancelled = transaction(async () => {
    await pass.request()
    throw new Error("annulée")
  })
  await expect(cancelled).rejects.toThrow("annulée")
  expect(enqueue).toHaveBeenCalledTimes(1)
})

test("une file indisponible est signalée, jamais levée", async () => {
  const error = new Error("file indisponible")
  const { report, pass } = setup(vi.fn(() => Promise.reject(error)))
  expect(await pass.request()).toBeUndefined()
  expect(report).toHaveBeenCalledExactlyOnceWith(error, { handled: true, context: { port: "PushPassPort" } })
})
