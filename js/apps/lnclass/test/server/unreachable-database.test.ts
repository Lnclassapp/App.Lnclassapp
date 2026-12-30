import { createServer, connect as dial, type Server, type Socket } from "node:net"
import { closeDatabase, configureDatabase, db, sql } from "@lnclass/db"
import { useTestDatabase } from "@lnclass/db/testing"
import { afterAll, afterEach, beforeAll, expect, it } from "vitest"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { captureLogs } from "#server/http/log.ts"
import type { PageContext } from "#server/http/pages.ts"
import { testApp, visitor } from "../support/index.ts"

/** Un relais entre l'application et la vraie base, partagée : le fermer la rend injoignable pour ce seul fichier. */
const sockets = new Set<Socket>()
let relay: Server
let port = 0
let database: { url: string; drop: () => Promise<void> }

async function reachable(): Promise<void> {
  const base = new URL(database.url)
  relay = createServer((client) => {
    const server = dial(Number(base.port || 5432), base.hostname || "127.0.0.1")
    for (const [from, to] of [
      [client, server],
      [server, client],
    ] as const) {
      sockets.add(from)
      from.on("error", () => to.destroy()).on("close", () => to.destroy())
      from.pipe(to)
    }
  })
  await new Promise<void>((resolve) => relay.listen(port, "127.0.0.1", resolve))
  const address = relay.address()
  if (address !== null && typeof address === "object") port = address.port
}
async function unreachable(): Promise<void> {
  const closed = new Promise((resolve) => relay.close(resolve))
  for (const socket of sockets) socket.destroy()
  sockets.clear()
  await closed
}

beforeAll(async () => {
  database = await useTestDatabase()
  await closeDatabase()
  await reachable()
  const url = new URL(database.url)
  url.hostname = "127.0.0.1"
  url.port = String(port)
  configureDatabase(url.href, { max: 2, waitMs: 5000, onLost: () => {} })
}, 60_000)
afterAll(async () => {
  await closeDatabase()
  await unreachable()
  await database.drop()
})
afterEach(() => captureLogs(null))

const routes = (router: Router): void => {
  router.get("/api/probe/read", open(), async (c) => {
    await sql`SELECT 1`.execute(db())
    return c.json({ read: true })
  })
}
/** Le statut de la page est celui de l'appel, comme loadScreen. */
const render = async (_: Request, { apiFetch }: PageContext): Promise<Response> =>
  new Response("<p>écran</p>", { status: (await apiFetch("/api/probe/read")).status, headers: { "Content-Type": "text/html" } })
testApp(routes, { pages: render })

const read = () => visitor().get("/api/probe/read")
const page = () => visitor().get("/students", { headers: { Accept: "text/html" } })

it("base injoignable : 500 sans détail, comme Rails, puis tout revient sans redémarrer", async () => {
  expect((await read()).status).toBe(200)
  const lines: string[] = []
  captureLogs((line) => lines.push(line))

  await unreachable()
  for (let attempt = 0; attempt < 3; attempt++) {
    const refused = await read()
    expect([refused.status, refused.json]).toEqual([500, { error: "internal" }])
  }
  const failed = await page()
  expect(failed.status).toBe(500)
  expect(failed.text).toContain("Une erreur est survenue")
  expect(failed.text).not.toMatch(/ECONNREFUSED|127\.0\.0\.1|postgres|SELECT/i)
  // Le contrôle de vie le dit, sans détail : la production ne bascule pas vers un serveur sans base.
  const down = await visitor().get("/up")
  expect([down.status, down.text]).toEqual([503, ""])
  expect(lines.join("\n")).toContain("ECONNREFUSED")

  await reachable()
  expect(await read()).toMatchObject({ status: 200, json: { read: true } })
  expect((await page()).status).toBe(200)
  expect((await visitor().get("/up")).status).toBe(200)
})
