import { beforeAll, describe, expect, it } from "vitest"
import { z } from "zod"
import { limitBody, readJson, readMultipart, readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { testApp, upload, visitor } from "../support/index.ts"

const schema = z.object({ course: z.object({ name: z.string().default("") }) })
const probe = (router: Router): void => {
  router.post("/api/probe/json", open(), async (c) => c.json(await readJson(c, schema)))
  router.get("/api/probe/query", open(), (c) => c.json(readQuery(c, z.object({ page: z.coerce.number().int().default(1) }))))
  router.post("/api/probe/small", open(), limitBody(10), async (c) => c.json(await readJson(c, z.unknown())))
  router.post("/api/probe/files", open(), async (c) => {
    const form = await readMultipart(c)
    const photo = form.file("photo")
    return c.json({
      fields: form.fields,
      ids: form.values("ids[]"),
      photo: photo && { name: photo.filename, type: photo.contentType, bytes: [...photo.bytes] },
      count: form.files("files[]").length,
    })
  })
}
beforeAll(() => testApp(probe))

describe("JSON", () => {
  it("un corps attendu est lu, ses valeurs par défaut posées", async () => {
    expect((await visitor().post("/api/probe/json", { course: { other: 1 } })).json).toEqual({ course: { name: "" } })
  })

  it.each([
    ["illisible", "{"],
    ["vide", ""],
    ["un texte à la place d'un objet", { course: "x" }],
    ["un tableau à la place d'un texte", { course: { name: ["a"] } }],
    ["un objet à la place d'un texte", { course: { name: { $gt: "" } } }],
    ["null", "null"],
  ])("%s : 400, jamais 500, sans détail", async (_title, body) => {
    expect(await visitor().post("/api/probe/json", body)).toMatchObject({ status: 400, json: { error: "refused" } })
  })

  it("un corps trop gros est refusé, avec ou sans sa longueur", async () => {
    expect((await visitor().post("/api/probe/small", { a: "123456789" })).status).toBe(413)
    expect((await visitor().post("/api/probe/small", { a: 1 })).status).toBe(200)
  })
})

describe("adresse", () => {
  it("la dernière valeur d'un nom répété, comme Rack ; une valeur forgée répond 400", async () => {
    expect((await visitor().get("/api/probe/query?page=2&page=3")).json).toEqual({ page: 3 })
    expect((await visitor().get("/api/probe/query")).json).toEqual({ page: 1 })
    expect((await visitor().get("/api/probe/query?page=abc")).status).toBe(400)
    expect((await visitor().get("/api/probe/query?page=%E0%A4%A")).status).toBe(400)
  })
})

describe("fichiers", () => {
  it("champs, listes et fichier", async () => {
    const form = upload({ title: "Photo" }, { photo: { bytes: new Uint8Array([255, 216, 0]), name: "é.jpg", type: "image/jpeg" } })
    form.append("title", "Autre")
    form.append("ids[]", "1")
    form.append("ids[]", "2")
    expect((await visitor().post("/api/probe/files", form)).json).toEqual({
      fields: { title: "Autre", "ids[]": "2" },
      ids: ["1", "2"],
      photo: { name: "é.jpg", type: "image/jpeg", bytes: [255, 216, 0] },
      count: 0,
    })
  })

  it("un champ vide ou du texte à la place du fichier : aucun fichier", async () => {
    const empty = upload({}, { photo: { bytes: "", name: "", type: "application/octet-stream" } })
    expect((await visitor().post("/api/probe/files", empty)).json).toMatchObject({ photo: null })
    expect((await visitor().post("/api/probe/files", upload({ photo: "x" }))).json).toMatchObject({ photo: null })
  })

  it("plus de 128 fichiers : 400 ; un corps mal formé : 400 ; du JSON : 415", async () => {
    const many = new FormData()
    for (let index = 0; index < 129; index++) many.append("files[]", new File(["x"], `${index}.txt`))
    expect((await visitor().post("/api/probe/files", many)).status).toBe(400)
    const broken = await visitor().post("/api/probe/files", "rien", { headers: { "Content-Type": "multipart/form-data; boundary=x" } })
    expect(broken.status).toBe(400)
    expect((await visitor().post("/api/probe/files", {})).status).toBe(415)
  })
})
