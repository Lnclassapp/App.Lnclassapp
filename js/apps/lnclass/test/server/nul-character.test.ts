import { db, jsonb } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { sql } from "kysely"
import { beforeAll, describe, expect, it } from "vitest"
import { z } from "zod"
import { queryParam, readJson, readMultipart } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { testApp, upload, visitor, withDatabase } from "../support/index.ts"

const body = z.object({ text: z.string() })
const stored = async (text: string) => (await sql<{ text: string }>`select ${text}::text as text`.execute(db())).rows[0]
const probe = (router: Router): void => {
  router.post("/api/probe/text", open(), async (c) => c.json(await stored((await readJson(c, body)).text)))
  router.post("/api/probe/jsonb", open(), async (c) =>
    c.json((await sql`select ${jsonb(await readJson(c, body))} ->> 'text' as text`.execute(db())).rows[0]),
  )
  router.post("/api/probe/form", open(), async (c) => c.json(await stored((await readMultipart(c)).fields.text ?? "")))
  router.post("/api/probe/unstored", open(), async (c) => c.json({ length: (await readJson(c, body)).text.length }))
  router.get("/api/probe/query", open(), async (c) => c.json(await stored(queryParam(c, "q") ?? "")))
  router.get("/api/probe/path/:text", open(), async (c) => c.json(await stored(c.req.param("text"))))
}

withDatabase()
beforeAll(() => testApp(probe))

describe("un caractère nul, que PostgreSQL ne range pas : 400, jamais 500", () => {
  const refused = { status: 400, json: { error: "refused" } }
  const text = "a\u0000b"
  it(
    "texte posté",
    inRollback(async () => expect(await visitor().post("/api/probe/text", { text })).toMatchObject(refused)),
  )
  it(
    "texte rangé en jsonb",
    inRollback(async () => expect(await visitor().post("/api/probe/jsonb", { text })).toMatchObject(refused)),
  )
  it(
    "champ de formulaire",
    inRollback(async () => expect(await visitor().post("/api/probe/form", upload({ text }))).toMatchObject(refused)),
  )
  it(
    "paramètre d'adresse",
    inRollback(async () => expect(await visitor().get("/api/probe/query?q=a%00b")).toMatchObject(refused)),
  )
  it(
    "chemin",
    inRollback(async () => expect(await visitor().get("/api/probe/path/a%00b")).toMatchObject(refused)),
  )

  it(
    "ce que la base ne lit pas passe, comme en Rails : le use case le juge",
    inRollback(async () => expect((await visitor().post("/api/probe/unstored", { text })).json).toEqual({ length: 3 })),
  )
  it(
    "« \\u0000 » écrit en toutes lettres est un texte comme un autre",
    inRollback(async () => {
      const written = { text: "a\\u0000b" }
      for (const kind of ["text", "jsonb"] as const) expect((await visitor().post(`/api/probe/${kind}`, written)).json).toEqual(written)
    }),
  )
})
