import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { db, sql } from "../src/index.ts"
import { create, inRollback, useTestDatabase } from "../src/testing/index.ts"
import { answer, make, remove, type Values } from "./refus.ts"

let drop: () => Promise<void>
beforeAll(async () => {
  drop = (await useTestDatabase()).drop
}, 60_000)
afterAll(() => drop())

describe("mesures de santé", () => {
  const HOUR = new Date("2026-12-09T10:00:00.000Z")
  const COUNTER = "integer not null default 0"
  const COLUMNS = {
    count: "integer not null",
    duration_ms_max: COUNTER,
    duration_ms_sum: "bigint not null default 0",
    failures: COUNTER,
    gt_10000: COUNTER,
    hour: "timestamp(6) without time zone not null",
    key: "character varying(120) not null",
    kind: "character varying(8) not null",
    le_100: COUNTER,
    le_1000: COUNTER,
    le_10000: COUNTER,
    le_1500: COUNTER,
    le_200: COUNTER,
    le_2000: COUNTER,
    le_300: COUNTER,
    le_3000: COUNTER,
    le_500: COUNTER,
    le_750: COUNTER,
  }
  const PERSONAL = /user|student|teacher|school|ip|path|url|param|agent|message|email|name|phone/
  const measure = (values: Values = {}) =>
    answer(() => make("health_samples", { hour: HOUR, kind: "request", key: "catalog/courses#show", ...values }))

  test("la table n'a que ses compteurs : rien qui porte une personne, une adresse ou un message", async () => {
    const { rows } = await sql<{ name: string; type: string }>`
      SELECT a.attname AS name, format_type(a.atttypid, a.atttypmod) || CASE WHEN a.attnotnull THEN ' not null' ELSE '' END
             || coalesce(' default ' || replace(replace(pg_get_expr(d.adbin, d.adrelid), '''', ''), '::bigint', ''), '') AS type
      FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
      WHERE a.attrelid = 'health_samples'::regclass AND a.attnum > 0 AND NOT a.attisdropped AND a.attname <> 'id'`.execute(db())
    expect(Object.fromEntries(rows.map(({ name, type }) => [name, type]))).toEqual(COLUMNS)
    expect(Object.keys(COLUMNS).filter((name) => PERSONAL.test(name))).toEqual([])
  })

  test(
    "une mesure est unique par heure, genre et clé",
    inRollback(async () => {
      expect(await measure()).toBe("acceptée")
      expect(await measure()).toMatch(/^23505 index_health_samples_/)
      expect(await measure({ hour: new Date("2026-12-09T11:00:00.000Z") })).toBe("acceptée")
      expect(await measure({ kind: "job" })).toBe("acceptée")
    }),
  )

  test.each<[string, Values, string]>([
    ["une requête", { kind: "request" }, "acceptée"],
    ["une tâche", { kind: "job" }, "acceptée"],
    ["une erreur et sa source", { kind: "error", key: "ActiveRecord::Deadlocked@application.action_dispatch" }, "acceptée"],
    ["un autre genre", { kind: "user" }, "23514 health_samples_kind_values"],
    ["une clé avec des paramètres", { key: "catalog/courses#show?q=secret" }, "23514 health_samples_key_is_not_a_url"],
    ["une clé avec une valeur", { key: "q=1" }, "23514 health_samples_key_is_not_a_url"],
  ])("%s", (_, values, expected) =>
    inRollback(async () => {
      expect(await measure(values)).toBe(expected)
    })(),
  )

  test("la lecture a son index, par genre puis par heure", async () => {
    const { rows } = await sql<{ indexdef: string }>`SELECT indexdef FROM pg_indexes WHERE tablename = 'health_samples'`.execute(db())
    expect(rows.map(({ indexdef }) => indexdef)).toContainEqual(expect.stringMatching(/^CREATE INDEX .* \(kind, hour\)$/))
  })
})

describe("notifications", () => {
  test(
    "une adresse d'abonnement est obligatoire et unique",
    inRollback(async () => {
      const { endpoint } = await create("push_subscriptions")
      expect(await answer(() => create("push_subscriptions", { endpoint }))).toMatch(/^23505 /)
      expect(await answer(() => make("push_subscriptions", { endpoint: null }))).toBe("23502 endpoint")
    }),
  )

  test(
    "supprimer la session garde l'abonnement, qui perd sa session",
    inRollback(async () => {
      const session = await create("sessions")
      const { id } = await create("push_subscriptions", { user_id: session.user_id, session_id: session.id })
      await remove("sessions", session.id)
      expect(await db().selectFrom("push_subscriptions").select(["id", "session_id"]).where("id", "=", id).execute()).toEqual([
        { id, session_id: null },
      ])
    }),
  )

  test(
    "un compte a une seule préférence",
    inRollback(async () => {
      const { user_id } = await create("push_preferences")
      expect(await answer(() => create("push_preferences", { user_id }))).toMatch(/^23505 /)
    }),
  )

  test(
    "un envoi est unique par compte, motif et objet, avec un motif et un statut connus",
    inRollback(async () => {
      const { user_id, motive, object_key } = await create("push_deliveries")
      const send = (values: Values) => answer(() => make("push_deliveries", values))
      expect(await send({ user_id, motive, object_key })).toMatch(/^23505 /)
      expect(await send({ user_id, motive, object_key: "autre" })).toBe("acceptée")
      expect(await send({ motive: "promo" })).toBe("23514 push_deliveries_motive_check")
      expect(await send({ status: "sent" })).toBe("23514 push_deliveries_status_check")
      expect(await send({ object_key: null })).toBe("23502 object_key")
    }),
  )
})
