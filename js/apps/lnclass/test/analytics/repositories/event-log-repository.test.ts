import { db, transaction } from "@lnclass/db"
import { inRollback, useTestDatabase } from "@lnclass/db/testing"
import { Event, type EventInput } from "@lnclass/domain/analytics/entities/event"
import { afterAll, beforeAll, expect, test, vi } from "vitest"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
})
afterAll(() => drop())

const AT = new Date("2026-12-02T10:00:00Z")
const repository = new EventLogRepository()
const event = (given: Partial<EventInput> = {}) => new Event({ name: "class_created", occurredAt: AT, ...given })
const login = (given: Partial<EventInput> = {}) => event({ name: "login_succeeded", properties: { kind: "pin" }, ...given })
const rows = () => db().selectFrom("analytics_events").selectAll().execute()

test(
  "écrit l'événement avec son jour d'Abidjan",
  inRollback(async () => {
    const written = event({ userId: 5, role: "teacher", schoolId: 2, dedupKey: "class:9", properties: { level: "6eme" } })
    expect(await repository.record({ event: written })).toBe(true)
    expect(await rows()).toMatchObject([
      {
        name: "class_created",
        user_id: 5,
        role: "teacher",
        school_id: 2,
        dedup_key: "class:9",
        properties: { level: "6eme" },
        backfilled: false,
        occurred_on: "2026-12-02",
        occurred_at: AT,
      },
    ])
  }),
)

test(
  "un doublon (nom, clé) est ignoré, et rend quand même true",
  inRollback(async () => {
    expect(await repository.record({ event: event({ dedupKey: "class:9" }) })).toBe(true)
    expect(await repository.record({ event: event({ dedupKey: "class:9", userId: 99 }) })).toBe(true)
    expect(await rows()).toMatchObject([{ user_id: null }])
  }),
)

test(
  "la même clé sous un autre nom est un autre événement ; sans clé, rien n'est dédoublonné",
  inRollback(async () => {
    for (const written of [event({ dedupKey: "k" }), login({ dedupKey: "k" }), login(), login()])
      await repository.record({ event: written })
    expect(await rows()).toHaveLength(4)
  }),
)

test(
  "un échec SQL rend false, est signalé, et laisse la transaction du geste utilisable",
  inRollback(async () => {
    const report = vi.fn()
    // \u0000 est refusé par jsonb au niveau SQL.
    const failing = event({ name: "visit_landed", userId: 5, dedupKey: "visit:k", properties: { page: "a\u0000b" } })
    await transaction(async () => {
      expect(await new EventLogRepository({ errors: { report } }).record({ event: failing })).toBe(false)
      expect(await rows()).toHaveLength(0)
      expect(await repository.record({ event: event() })).toBe(true)
    })
    expect(await rows()).toHaveLength(1)
    const context = { event: "visit_landed", user_id: 5, dedup_key: "visit:k" }
    expect(report).toHaveBeenCalledExactlyOnceWith(expect.anything(), { handled: true, severity: "error", context })
  }),
)

test(
  "une reprise écrit tout en une instruction et ne compte que les lignes écrites",
  inRollback(async () => {
    const events = [event({ dedupKey: "a" }), event({ dedupKey: "b", backfilled: true }), login()]
    expect(await repository.recordMany({ events })).toBe(3)
    // a et b sont ignorés ; l'événement sans clé et c sont neufs.
    expect(await repository.recordMany({ events: [...events, event({ dedupKey: "c" })] })).toBe(2)
    expect(await repository.recordMany({ events: [] })).toBe(0)
    expect((await rows()).filter((row) => row.dedup_key === "b").map((row) => row.backfilled)).toEqual([true])
  }),
)
