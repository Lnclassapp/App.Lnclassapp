import type { Server } from "node:http"
import { type AddressInfo, connect } from "node:net"
import { serve } from "@hono/node-server"
import { afterEach, expect, it } from "vitest"
import { DEFAULT_BODY_BYTES, FILE_BODY_BYTES } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { SERVER_TIMEOUTS } from "#server/http/timeouts.ts"
import { testApp } from "../support/index.ts"

let server: Server | null = null
afterEach(() => {
  server?.closeAllConnections()
  server?.close()
})

const routes = (router: Router): void => {
  router.post("/api/probe/body", open(), async (c) => c.json({ size: (await c.req.text()).length }))
}
const app = testApp(routes)
async function listen(serverOptions: object): Promise<number> {
  const { fetch } = await app
  const started = serve({ fetch, port: 0, hostname: "127.0.0.1", serverOptions }) as Server
  server = started
  await new Promise((resolve) => started.once("listening", resolve))
  return (started.address() as AddressInfo).port
}
/** Envoie ces morceaux, un tous les `every` ms, et rend tout ce que le serveur a répondu avant de couper. */
function trickle(port: number, pieces: readonly string[], every: number): Promise<string> {
  return new Promise((resolve) => {
    const socket = connect(port, "127.0.0.1")
    let received = ""
    const rest = [...pieces]
    const timer = setInterval(() => {
      const piece = rest.shift()
      if (piece !== undefined && socket.writable) socket.write(piece)
    }, every)
    socket.on("data", (data) => {
      received += data
    })
    socket.on("error", () => {})
    socket.on("close", () => {
      clearInterval(timer)
      resolve(received)
    })
  })
}
const HEAD =
  "POST /api/probe/body HTTP/1.1\r\nHost: localhost\r\nSec-Fetch-Site: same-origin\r\nConnection: close\r\nContent-Type: application/json\r\nContent-Length: 6\r\n"

it("les délais sont posés, et laissent passer le plus long envoi d'un téléphone en 2G", async () => {
  await listen(SERVER_TIMEOUTS)
  expect(server).toMatchObject(SERVER_TIMEOUTS)
  expect(SERVER_TIMEOUTS.keepAliveTimeout).toBeGreaterThan(120_000) // Caddy, keepalive : 2 min
  const seconds = SERVER_TIMEOUTS.requestTimeout / 1000
  const slowest = (bytes: number) => (bytes * 8) / seconds / 1000 // kbit/s
  expect(slowest(DEFAULT_BODY_BYTES)).toBeLessThan(10)
  expect(slowest(FILE_BODY_BYTES)).toBeLessThan(150)
})

it("un corps lent mais dans le délai passe ; au-delà, 408, et le serveur continue de répondre", async () => {
  const port = await listen({ headersTimeout: 400, requestTimeout: 800, connectionsCheckingInterval: 50 })
  const pieces = [`${HEAD}\r\n`, ..."abcdef"]
  expect(await trickle(port, pieces, 50)).toContain('{"size":6}')
  expect(await trickle(port, pieces, 300)).toMatch(/^HTTP\/1\.1 408/)
  expect(await trickle(port, pieces, 50)).toContain('{"size":6}')
})

it("des en-têtes jamais finis : 408 au bout du délai", async () => {
  const port = await listen({ headersTimeout: 200, requestTimeout: 5000, connectionsCheckingInterval: 50 })
  expect(await trickle(port, [HEAD], 10)).toMatch(/^HTTP\/1\.1 408/)
})

it("une connexion gardée, inactive plus longtemps que le délai des en-têtes, sert encore la requête suivante", async () => {
  const port = await listen({ headersTimeout: 200, requestTimeout: 5000, keepAliveTimeout: 5000, connectionsCheckingInterval: 50 })
  const kept = `${HEAD.replace("Connection: close\r\n", "")}\r\nabcdef`
  const received = await trickle(port, [kept, "", "", "", "", "", `${HEAD}\r\nabcdef`], 100)
  expect(received.match(/HTTP\/1\.1 200/g)).toHaveLength(2)
})
