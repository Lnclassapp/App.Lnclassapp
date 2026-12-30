import { createHash } from "node:crypto"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { brotliDecompressSync, gunzipSync } from "node:zlib"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { connect } from "../src/infrastructure/database.ts"
import { listen, trialApp } from "./support.ts"

const SCRIPT = 'window.demarre = "é"'
const STYLE = "body{margin:0}"
const INDEX = `<!doctype html><script>${SCRIPT}</script><style>${STYLE}</style><script type="module" src="/assets/app-abc.js"></script>`
const JS = `console.log("${"lnclass ".repeat(400)}")`

const dir = mkdtempSync(join(tmpdir(), "api-site-"))
mkdirSync(join(dir, "assets"))
writeFileSync(join(dir, "index.html"), INDEX)
writeFileSync(join(dir, "sw.js"), "self.skipWaiting()")
writeFileSync(join(dir, "manifest.webmanifest"), "{}")
writeFileSync(join(dir, "assets/app-abc.js"), JS)
writeFileSync(join(dir, "assets/police-abc.woff2"), "police")
writeFileSync(join(dir, ".env"), "SECRET=1")

// Aucune de ces réponses ne lit la base : une adresse morte le prouve.
const db = connect("postgresql://nobody@127.0.0.1:1/api_rien", () => {})
const trial = trialApp(db, { staticDir: dir })
const PAGE = { "Sec-Fetch-Mode": "navigate", Accept: "text/html" }
const get = (path: string, headers: Record<string, string> = {}) => trial.request(path, { headers })
afterAll(async () => {
  rmSync(dir, { recursive: true })
  await db.destroy()
})

describe("fichiers de l'app", () => {
  it("garde un an les fichiers à empreinte et revalide les autres", async () => {
    expect((await get("/assets/app-abc.js")).headers.get("cache-control")).toBe("public, max-age=31536000, immutable")
    expect((await get("/assets/police-abc.woff2")).headers.get("content-type")).toBe("font/woff2")
    for (const [path, type] of [
      ["/", "text/html"],
      ["/index.html", "text/html"],
      ["/sw.js", "text/javascript"],
      ["/manifest.webmanifest", "application/manifest+json"],
    ] as const) {
      const reply = await get(path)
      expect(reply.status, path).toBe(200)
      expect(reply.headers.get("cache-control"), path).toBe("no-cache")
      expect(reply.headers.get("content-type"), path).toContain(type)
    }
  })

  it("rend 304 si le fichier n'a pas changé", async () => {
    const etag = (await get("/sw.js")).headers.get("etag") ?? ""
    const reply = await get("/sw.js", { "If-None-Match": etag })
    expect(reply.status).toBe(304)
    expect(await reply.text()).toBe("")
    expect((await get("/sw.js", { "If-None-Match": 'W/"autre"' })).status).toBe(200)
  })

  it("compresse en brotli, sinon en gzip, sinon pas", async () => {
    const read = async (accept: string) => {
      const reply = await get("/assets/app-abc.js", { "Accept-Encoding": accept })
      expect(reply.headers.get("vary")).toContain("Accept-Encoding")
      return { encoding: reply.headers.get("content-encoding"), body: Buffer.from(await reply.arrayBuffer()) }
    }
    const br = await read("gzip, deflate, br, zstd")
    expect(br.encoding).toBe("br")
    expect(brotliDecompressSync(br.body).toString()).toBe(JS)
    const gzip = await read("gzip;q=1.0, br;q=0")
    expect(gzip.encoding).toBe("gzip")
    expect(gunzipSync(gzip.body).toString()).toBe(JS)
    expect(await read("")).toEqual({ encoding: null, body: Buffer.from(JS) })
  })
})

describe("adresses des écrans", () => {
  it.each(["/lecon/lecon-vecteurs", "/mesures", "/connexion?suite=1"])("rend l'app pour %s", async (path) => {
    const reply = await get(path, PAGE)
    expect(reply.status).toBe(200)
    expect(await reply.text()).toBe(INDEX)
    expect(reply.headers.get("cache-control")).toBe("no-cache")
  })

  it.each([
    "/api/v1/rien",
    "/api",
    "/assets/disparu-abc.js",
    "/assets",
    "/assets/",
    "/trial/copies",
    "/up/rien",
    "/disparu.js",
    "/.env",
    "/../package.json",
    "/%2e%2e/package.json",
    "/..%2fpackage.json",
    "/assets/..%2f..%2fpackage.json",
  ])("ne rend jamais l'app ni un autre fichier pour %s", async (path) => {
    const reply = await get(path, PAGE)
    expect([401, 404]).toContain(reply.status)
    expect(reply.headers.get("content-type")).toContain("application/json")
  })

  it("ne rend pas l'app à un fetch ni à un script pour une adresse inconnue", async () => {
    expect((await get("/lecon/x", { "Sec-Fetch-Mode": "cors", Accept: "*/*" })).status).toBe(404)
    expect((await get("/lecon/x", { "Sec-Fetch-Mode": "no-cors", Accept: "text/html" })).status).toBe(404)
    expect((await get("/lecon/x")).status).toBe(404)
  })
})

describe("en-têtes de sécurité", () => {
  const hash = (text: string) => `'sha256-${createHash("sha256").update(text).digest("base64")}'`

  it("n'autorise que nos scripts et ceux du build, par leur empreinte", async () => {
    const policy = (await get("/")).headers.get("content-security-policy") ?? ""
    const directives = new Map(policy.split("; ").map((part) => [part.split(" ")[0], part.split(" ").slice(1)]))
    expect(directives.get("default-src")).toEqual(["'none'"])
    expect(directives.get("script-src")).toEqual(["'self'", hash(SCRIPT)])
    expect(directives.get("style-src")).toEqual(["'self'", hash(STYLE)])
    expect(directives.get("frame-ancestors")).toEqual(["'none'"])
    expect(directives.get("base-uri")).toEqual(["'none'"])
    const inline = [...directives].filter(([, sources]) => sources.includes("'unsafe-inline'")).map(([name]) => name)
    expect(inline).toEqual(["style-src-attr"])
    expect(policy).not.toMatch(/unsafe-eval|\*|https?:/)
  })

  it.each(["/", "/assets/app-abc.js", "/sw.js", "/api/v1/home", "/api/v1/rien", "/disparu.js", "/robots.txt", "/up"])(
    "sont posés sur %s",
    async (path) => {
      const { headers } = await get(path)
      expect(headers.get("x-content-type-options")).toBe("nosniff")
      expect(headers.get("referrer-policy")).toBe("no-referrer")
      expect(headers.get("x-robots-tag")).toContain("noindex")
      expect(headers.get("strict-transport-security")).toMatch(/^max-age=\d+$/)
      expect(headers.get("content-security-policy")).toContain("frame-ancestors 'none'")
    },
  )

  it("ferme le site aux moteurs de recherche", async () => {
    expect(await (await get("/robots.txt")).text()).toBe("User-agent: *\nDisallow: /\n")
  })

  it("/up dit que la base ne répond pas, sans détail", async () => {
    const reply = await get("/up")
    expect(reply.status).toBe(503)
    expect(await reply.json()).toEqual({ error: "database" })
  })
})

describe("par un vrai serveur", () => {
  let server: Awaited<ReturnType<typeof listen>>
  beforeAll(async () => {
    server = await listen(trial.app)
  })
  afterAll(() => server.close())

  it("sert les pages, et HEAD sans corps", async () => {
    const page = await fetch(`${server.url}/mesures`, { headers: { Accept: "text/html" } })
    // fetch de Node s'annonce « cors », comme un script : c'est un 404.
    expect(page.status).toBe(404)
    const root = await fetch(`${server.url}/`)
    expect(await root.text()).toBe(INDEX)
    const head = await fetch(`${server.url}/assets/app-abc.js`, { method: "HEAD" })
    expect(head.status).toBe(200)
    expect(await head.text()).toBe("")
  })
})
