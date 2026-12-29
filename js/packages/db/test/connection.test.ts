import { setTimeout as wait } from "node:timers/promises"
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest"
import { connect } from "../src/connection.ts"
import { closeDatabase, configureDatabase, db, sql, transaction } from "../src/index.ts"
import { useTestDatabase } from "../src/testing/index.ts"

let database: { url: string; drop: () => Promise<void> }
const lost = vi.fn((_: Error) => {})
beforeAll(async () => {
  database = await useTestDatabase()
  await closeDatabase()
  configureDatabase(database.url, { max: 1, onLost: lost })
}, 60_000)
afterEach(() => lost.mockClear())
afterAll(() => database.drop())

const pid = async () => (await sql<{ pid: number }>`SELECT pg_backend_pid() AS pid`.execute(db())).rows[0]?.pid ?? 0
/** La base redémarre, ou le réseau tombe : la connexion est coupée depuis une autre. */
const cut = async (target: number) => {
  const other = connect(database.url, { max: 1 })
  await sql`SELECT pg_terminate_backend(${target}::int)`.execute(other)
  await other.destroy()
  await vi.waitFor(() => expect(lost).toHaveBeenCalled())
}

// Sans écouteur sur la connexion, Node arrête tout le processus : Vitest le signale comme « Unhandled Error » et échoue.
test("coupée au repos : dite une fois, et la requête suivante passe", async () => {
  const first = await pid()
  await cut(first)
  expect(await pid()).not.toBe(first)
  expect(lost).toHaveBeenCalledOnce()
})

test("coupée dans une transaction, entre deux requêtes : elle échoue, le processus vit, la suivante passe", async () => {
  let first = 0
  const cutInside = transaction(async () => {
    first = await pid()
    await cut(first)
    await pid()
  })
  await expect(cutInside).rejects.toThrow()
  expect(await transaction(pid)).not.toBe(first)
  expect(lost).toHaveBeenCalledOnce()
})

test("coupée pendant une requête : la même chose", async () => {
  const cutDuring = transaction(async () => {
    const target = await pid()
    const slow = sql`SELECT pg_sleep(10)`.execute(db())
    await Promise.all([expect(slow).rejects.toMatchObject({ code: "57P01" }), wait(100).then(() => cut(target))])
    await slow
  })
  await expect(cutDuring).rejects.toThrow()
  expect(await pid()).toBeGreaterThan(0)
})
