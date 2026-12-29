import { closeDatabase, configureDatabase, db, sql, transaction } from "@lnclass/db"
import { useTestDatabase } from "@lnclass/db/testing"
import { afterAll, afterEach, beforeAll, expect, it } from "vitest"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { captureLogs } from "#server/http/log.ts"
import type { PageContext } from "#server/http/pages.ts"
import { testApp, visitor } from "../support/index.ts"

let database: { url: string; drop: () => Promise<void> }
beforeAll(async () => {
  database = await useTestDatabase()
  await closeDatabase()
  // L'attente vaut aussi pour ouvrir la connexion : 100 ms ne suffisent pas sur une machine chargée.
  configureDatabase(database.url, { max: 1, waitMs: 1000 })
}, 60_000)
afterAll(() => database.drop())
afterEach(() => captureLogs(null))

const read = () => sql`SELECT 1`.execute(db())
const routes = (router: Router): void => {
  router.get("/api/probe/read", open(), async (c) => {
    await read()
    return c.json({ read: true })
  })
}
/** Le statut de la page est celui de l'appel, comme loadScreen. */
const render = async (_: Request, { apiFetch }: PageContext): Promise<Response> =>
  new Response("<p>écran</p>", { status: (await apiFetch("/api/probe/read")).status, headers: { "Content-Type": "text/html" } })
testApp(routes, { pages: render })

/** La seule connexion est prise par quelqu'un d'autre pendant ce bloc. */
async function whileFull<T>(block: () => Promise<T>): Promise<T> {
  const taken = Promise.withResolvers<void>()
  const released = Promise.withResolvers<void>()
  const held = transaction(async () => {
    await read()
    taken.resolve()
    await released.promise
  })
  await Promise.race([taken.promise, held])
  try {
    return await block()
  } finally {
    released.resolve()
    await held
  }
}

it("toutes les connexions prises : 503 avec Retry-After, écrit au journal, puis tout revient", async () => {
  const lines: string[] = []
  captureLogs((line) => lines.push(line))
  const refused = await whileFull(() => visitor().get("/api/probe/read"))
  expect(refused).toMatchObject({ status: 503, json: { error: "unavailable" } })
  expect(refused.headers.get("Retry-After")).toBe("5")
  expect(lines.map((line) => JSON.parse(line))).toContainEqual(expect.objectContaining({ level: "error", event: "database_overloaded" }))
  expect((await visitor().get("/api/probe/read")).status).toBe(200)
})

it("une page : la page d'erreur en français, avec le même statut et le même en-tête", async () => {
  const page = await whileFull(() => visitor().get("/students", { headers: { Accept: "text/html" } }))
  expect(page.status).toBe(503)
  expect(page.headers.get("Retry-After")).toBe("5")
  expect(page.text).toContain("Une erreur est survenue")
})
