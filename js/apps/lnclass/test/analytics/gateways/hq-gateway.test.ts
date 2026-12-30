import { createHmac } from "node:crypto"
import { HqRefused, HqUnreachable } from "@lnclass/domain/analytics/ports/hq-gateway-port"
import { expect, it } from "vitest"
import { HqGateway } from "#server/infrastructure/analytics/gateways/hq-gateway.ts"

const SECRET = "s".repeat(32)
const BATCH = { complete_until: new Date("2026-10-07T12:00:00Z"), facts: [] }
const gateway = (answer: () => Response | Promise<Response>, seen: { url: string; init: RequestInit }[] = []) =>
  new HqGateway({
    url: "https://hq.test",
    secret: SECRET,
    fetch: async (url, init) => {
      seen.push({ url: String(url), init: init ?? {} })
      return answer()
    },
  })

it("signe le corps exact et rend l'heure de HQ", async () => {
  const seen: { url: string; init: RequestInit }[] = []
  const until = await gateway(() => Response.json({ added: 0, known: 0, complete_until: "2026-10-07T11:00:00.000Z" }), seen).send(BATCH)
  expect(until).toEqual(new Date("2026-10-07T11:00:00Z"))
  const [call] = seen
  expect(call?.url).toBe("https://hq.test/api/faits")
  const [, time, hex] = /^t=(\d+),v1=([\da-f]{64})$/.exec(new Headers(call?.init.headers).get("x-lnclass-signature") ?? "") ?? []
  expect(hex).toBe(createHmac("sha256", SECRET).update(`${time}.${call?.init.body}`).digest("hex"))
})

it("distingue une panne, à réessayer, d'un refus, à corriger", async () => {
  const offline = () => Promise.reject(new TypeError("fetch failed"))
  await expect(gateway(offline).send(BATCH)).rejects.toBeInstanceOf(HqUnreachable)
  for (const status of [200, 302, 404, 429, 503])
    await expect(gateway(() => new Response("<html>", { status })).send(BATCH)).rejects.toBeInstanceOf(HqUnreachable)
  await expect(gateway(() => new Response("détail", { status: 422 })).send(BATCH)).rejects.toBeInstanceOf(HqRefused)
  for (const status of [400, 401, 413]) {
    const refused = gateway(() => new Response("détail", { status })).send(BATCH)
    await expect(refused).rejects.toThrow(`statut ${status}`)
    await expect(refused).rejects.not.toBeInstanceOf(HqUnreachable)
  }
})
