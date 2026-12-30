import { once } from "node:events"
import { Agent, type IncomingMessage, request } from "node:http"
import type { AddressInfo } from "node:net"
import { serve } from "@hono/node-server"
import { beforeAll, describe, expect, it } from "vitest"
import { z } from "zod"
import { limitBody, MAX_BODY_BYTES, presentQuery, queryParam, readJson, readMultipart, readQuery } from "#server/http/body.ts"
import type { Router } from "#server/http/env.ts"
import { open, team } from "#server/http/guards.ts"
import { testApp, upload, visitor } from "../support/index.ts"

const schema = z.object({ course: z.object({ name: z.string().default("") }) })
const probe = (router: Router): void => {
  router.post("/api/probe/json", open(), async (c) => c.json(await readJson(c, schema)))
  router.get("/api/probe/query", open(), (c) => c.json(readQuery(c, z.object({ page: z.coerce.number().int().default(1) }))))
  router.get("/api/probe/filter", open(), (c) => c.json([queryParam(c, "q") ?? null, presentQuery(c, "q")]))
  router.post("/api/probe/small", open(), limitBody(10), async (c) => c.json(await readJson(c, z.unknown())))
  router.post("/api/probe/large", limitBody(MAX_BODY_BYTES), team(), async (c) => c.json(await readJson(c, z.unknown())))
  router.post("/api/probe/files", open(), limitBody(MAX_BODY_BYTES), async (c) => {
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
let app: Router
beforeAll(async () => {
  app = await testApp(probe)
})

const KIB = 1024
const TOO_LARGE = { error: "too_large", errors: { base: ["Le fichier est trop volumineux."] } }

/** Un corps envoyé par morceaux de 64 Ko, sans Content-Length ; « sent » dit ce que le serveur a vraiment lu. */
function chunked(path: string, bytes: number, headers: Record<string, string> = {}) {
  const sent = { bytes: 0 }
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (sent.bytes >= bytes) return controller.close()
      controller.enqueue(new Uint8Array(64 * KIB).fill(32))
      sent.bytes += 64 * KIB
    },
  })
  const request = new Request(`http://localhost${path}`, {
    method: "POST",
    body,
    duplex: "half",
    headers: { "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin", ...headers },
  } as RequestInit)
  return { sent, response: Promise.resolve(app.fetch(request)) }
}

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

describe("taille du corps", () => {
  it("sans limite écrite, 1 Mo au plus : 413, avec un texte à lire sous le formulaire", async () => {
    const under = await visitor().post("/api/probe/json", { course: { name: "é".repeat(500 * KIB) } })
    expect(under.status).toBe(200)
    expect(await visitor().post("/api/probe/json", { course: { name: "a".repeat(1024 * KIB) } })).toMatchObject({
      status: 413,
      json: TOO_LARGE,
    })
  })

  it("sans Content-Length, les octets reçus comptent, et la lecture s'arrête à la limite", async () => {
    const { sent, response } = chunked("/api/probe/json", 20 * 1024 * KIB)
    expect((await response).status).toBe(413)
    expect(sent.bytes).toBeLessThan(1500 * KIB)
  })

  it("la grande limite vient après la garde, même écrite avant elle : un visiteur reçoit 401 sans que rien ne soit lu", async () => {
    const { sent, response } = chunked("/api/probe/large", 20 * 1024 * KIB)
    expect((await response).status).toBe(401)
    expect(sent.bytes).toBeLessThanOrEqual(64 * KIB)
  })

  it("la grande limite ne vaut que pour des fichiers : 2 Mo de JSON restent refusés", async () => {
    const { response } = chunked("/api/probe/files", 2 * 1024 * KIB)
    expect((await response).status).toBe(413)
    const file = { bytes: new Uint8Array(2 * 1024 * KIB), name: "a.zip", type: "application/zip" }
    expect((await visitor().post("/api/probe/files", upload({}, { "files[]": file }))).json).toMatchObject({ count: 1 })
  })

  // Un vrai serveur : derrière un proxy, une même connexion porte les requêtes de plusieurs personnes.
  it.each([
    ["avec sa longueur", true],
    ["sans sa longueur", false],
  ])("après un corps refusé, %s, la requête suivante de la connexion reçoit sa réponse", async (_title, announced) => {
    const server = serve({ fetch: app.fetch, port: 0, overrideGlobalObjects: false })
    await once(server, "listening")
    const { port } = server.address() as AddressInfo
    const agent = new Agent({ keepAlive: true, maxSockets: 1 })
    const status = async (method: string, path: string, body = ""): Promise<number | undefined> => {
      const headers = {
        "Content-Type": "application/json",
        "Sec-Fetch-Site": "same-origin",
        ...(announced && { "Content-Length": body.length }),
      }
      const sent = request({ agent, port, method, path, headers })
      sent.end(body)
      const [reply] = (await once(sent, "response")) as [IncomingMessage]
      await once(reply.resume(), "end")
      return reply.statusCode
    }
    try {
      for (let i = 0; i < 3; i++) {
        expect(await status("POST", "/api/probe/json", " ".repeat(2 * 1024 * KIB))).toBe(413)
        expect(await status("GET", "/api/probe/query")).toBe(200)
      }
    } finally {
      agent.destroy()
      server.close()
    }
  })
})

describe("adresse", () => {
  it("la dernière valeur d'un nom répété, comme Rack ; une valeur forgée répond 400", async () => {
    expect((await visitor().get("/api/probe/query?page=2&page=3")).json).toEqual({ page: 3 })
    expect((await visitor().get("/api/probe/query")).json).toEqual({ page: 1 })
    expect((await visitor().get("/api/probe/query?page=abc")).status).toBe(400)
    expect((await visitor().get("/api/probe/query?page=%E0%A4%A")).status).toBe(400)
  })

  it.each([
    ["", [null, null]],
    ["?q=a&q=b", ["b", "b"]],
    ["?q=%20", [" ", null]],
    ["?q[]=a", [null, "q[]"]],
  ])("un filtre lu à part « %s »", async (search, read) => {
    expect((await visitor().get(`/api/probe/filter${search}`)).json).toEqual(read)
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

  it("4096 parties au plus, comme Rack ; au-delà 400, sans lire les champs", async () => {
    const form = (parts: number) => {
      const many = new FormData()
      for (let index = 0; index < parts; index++) many.append("ids[]", "1")
      return many
    }
    expect((await visitor().post("/api/probe/files", form(4096))).status).toBe(200)
    expect((await visitor().post("/api/probe/files", form(4097))).status).toBe(400)
  })

  it("une limite de plus de 70 signes, ou absente : 400 sans chercher les parties, ce qui bloquerait le serveur des dizaines de secondes", async () => {
    const send = (boundary: string, body: string) =>
      visitor().post("/api/probe/files", body, { headers: { "Content-Type": `multipart/form-data; boundary=${boundary}` } })
    const start = performance.now()
    expect((await send(`b${"-".repeat(900)}`, "-".repeat(4 * 1024 * KIB))).status).toBe(400)
    expect(performance.now() - start).toBeLessThan(1000)
    expect((await send("", "--\r\n")).status).toBe(400)
    const longest = "b".repeat(70)
    const form = `--${longest}\r\nContent-Disposition: form-data; name="title"\r\n\r\nPhoto\r\n--${longest}--\r\n`
    expect((await send(longest, form)).json).toMatchObject({ fields: { title: "Photo" } })
  })

  it("les en-têtes des parties tiennent en 1 Mo, toutes ensemble ; au-delà 413, sans les lire", async () => {
    const form = (parts: number, bytes: number) => {
      const part = `--x\r\nContent-Disposition: form-data; name="title"\r\nX-Note: ${"a".repeat(bytes)}\r\n\r\nPhoto\r\n`
      return `${part.repeat(parts)}--x--\r\n`
    }
    const headers = { "Content-Type": "multipart/form-data; boundary=x" }
    expect((await visitor().post("/api/probe/files", form(900, KIB), { headers })).json).toMatchObject({ fields: { title: "Photo" } })
    expect((await visitor().post("/api/probe/files", form(1100, KIB), { headers })).status).toBe(413)
    expect((await visitor().post("/api/probe/files", form(1, 1100 * KIB), { headers })).status).toBe(413)
  })

  it("1 Mo de texte au plus dans un formulaire, même là où un fichier peut être gros", async () => {
    const form = (kib: number) => upload({ body: "a".repeat(kib * KIB), title: "b".repeat(200 * KIB) })
    expect((await visitor().post("/api/probe/files", form(800))).status).toBe(200)
    expect(await visitor().post("/api/probe/files", form(900))).toMatchObject({ status: 413, json: TOO_LARGE })
  })

  it("du texte dont le nom imite un fichier reste compté ; un vrai fichier ne l'est pas", async () => {
    const part = (name: string, body: string) => `--x+y\r\nContent-Disposition: form-data; ${name}\r\n\r\n${body}\r\n`
    const headers = { "Content-Type": 'multipart/form-data; boundary="x+y"' }
    const forged = part('name="filename=a"', "a".repeat(1100 * KIB))
    expect((await visitor().post("/api/probe/files", `${forged}--x+y--\r\n`, { headers })).status).toBe(413)
    const file = part('name="photo"; filename="a.jpg"', "a".repeat(1100 * KIB))
    expect((await visitor().post("/api/probe/files", `${file}--x+y--\r\n`, { headers })).status).toBe(200)
  })
})
