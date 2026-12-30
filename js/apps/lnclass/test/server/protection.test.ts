import { useTestDatabase } from "@lnclass/db/testing"
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest"
import { configure, readConfig } from "#server/config.ts"
import type { Router } from "#server/http/env.ts"
import { open } from "#server/http/guards.ts"
import { captureLogs } from "#server/http/log.ts"
import { markSecret, REQUEST_HEADER, secret } from "#server/http/protection.ts"
import { testApp, upload, visitor } from "../support/index.ts"

const probe = (router: Router): void => {
  router.get("/api/probe", open(), (c) => c.json({ ok: true }))
  router.post("/api/probe", open(), (c) => c.json({ ok: true }))
  router.get("/api/probe/public", open(), (c) => c.body("fichier", 200, { "Cache-Control": "public, max-age=31536000" }))
  router.get("/api/probe/secret", open(), secret(), (c) => c.json({ code: "x" }))
  router.get("/api/probe/late", open(), (c) => {
    markSecret(c)
    return c.json({ code: "x" })
  })
  router.get("/api/probe/failure", open(), () => {
    throw new Error("détail interne 0700000000")
  })
}
const PRODUCTION = {
  NODE_ENV: "production",
  APP_HOSTS: "lnclass.app, www.lnclass.app, .lnclass.com",
  DATABASE_URL: "postgresql://probe@127.0.0.1/none",
  SECRET_KEY_BASE: "probe-".repeat(8),
  ACTIVE_RECORD_ENCRYPTION_PRIMARY_KEY: "probe",
  ACTIVE_RECORD_ENCRYPTION_DETERMINISTIC_KEY: "probe",
  ACTIVE_RECORD_ENCRYPTION_KEY_DERIVATION_SALT: "probe",
  ACTIVE_STORAGE_SERVICE: "local",
  STORAGE_ROOT: "/nonexistent",
  LOG_LEVEL: "error",
}
const inProduction = (env: Record<string, string> = {}): void => configure(readConfig({ ...PRODUCTION, ...env }))
const on = (host: string, headers: Record<string, string> = {}) => ({ headers: { Host: host, ...headers } })

// /up lit la base.
let database: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  database = await useTestDatabase()
})
afterAll(() => database.drop())
beforeEach(async () => {
  configure(null)
  captureLogs(() => {})
  await testApp(probe)
})
afterEach(() => {
  configure(null)
  captureLogs(null)
})

describe("en-têtes", () => {
  it("une CSP bloquante, sans tiers, avec un nonce neuf à chaque réponse", async () => {
    const [first, second] = [await visitor().get("/api/probe"), await visitor().get("/api/absent")]
    const nonces = [first, second].map(({ headers }) => {
      const csp = headers.get("Content-Security-Policy") ?? ""
      expect(csp).toMatch(/default-src 'self'/)
      expect(csp).toMatch(/object-src 'none'/)
      expect(csp).toMatch(/frame-ancestors 'none'/)
      const script = csp.match(/script-src [^;]*/)?.[0] ?? ""
      expect(script).not.toMatch(/unsafe-inline|unsafe-eval|https?:/)
      return script.match(/'nonce-([^']+)'/)?.[1]
    })
    expect(nonces[0]).toBeTruthy()
    expect(nonces[0]).not.toBe(nonces[1])
  })

  it("les en-têtes par défaut de Rails, sur une réponse comme sur une erreur", async () => {
    for (const path of ["/api/probe", "/api/absent", "/api/probe/failure"])
      expect(Object.fromEntries((await visitor().get(path)).headers), path).toMatchObject({
        "x-frame-options": "SAMEORIGIN",
        "x-content-type-options": "nosniff",
        "x-xss-protection": "0",
        "x-permitted-cross-domain-policies": "none",
        "referrer-policy": "strict-origin-when-cross-origin",
        "x-request-id": expect.stringMatching(/^[\w-]{36}$/),
      })
  })

  it("une erreur interne ne dit rien de son détail, ni à l'écran ni dans un cache", async () => {
    const lines: string[] = []
    captureLogs((line) => lines.push(line))
    const reply = await visitor().get("/api/probe/failure")
    expect(reply).toMatchObject({ status: 500, json: { error: "internal" } })
    expect(reply.headers.get("Cache-Control")).toBe("no-cache")
    expect(lines.map((line) => JSON.parse(line))).toContainEqual(
      expect.objectContaining({ level: "error", event: "error", route: "GET /api/probe/failure" }),
    )
  })
})

describe("caches", () => {
  it("une réponse sans secret se revalide ; une réponse secrète ne reste nulle part", async () => {
    expect((await visitor().get("/api/probe")).headers.get("Cache-Control")).toBe("max-age=0, private, must-revalidate")
    for (const path of ["secret", "late"]) {
      const { headers } = await visitor().get(`/api/probe/${path}`)
      expect([headers.get("Cache-Control"), headers.get("Pragma")], path).toEqual(["no-store", "no-cache"])
    }
  })

  it("une lecture inchangée répond 304", async () => {
    const etag = (await visitor().get("/api/probe")).headers.get("ETag") ?? ""
    expect(etag).not.toBe("")
    expect((await visitor().get("/api/probe", { headers: { "If-None-Match": etag } })).status).toBe(304)
  })
})

describe("écritures venues d'ailleurs", () => {
  const send = (headers: Record<string, string>, body: object | FormData = {}) => visitor().post("/api/probe", body, { headers })

  it("notre page passe ; une autre origine, un autre site ou aucune preuve : 422", async () => {
    expect((await send({})).status).toBe(200)
    for (const headers of [
      { Origin: "https://evil.example" },
      { Origin: "null" },
      { Origin: "http://localhost:81" },
      { "Sec-Fetch-Site": "cross-site" },
      { "Sec-Fetch-Site": "same-site" },
    ])
      expect(await send(headers as Record<string, string>), JSON.stringify(headers)).toMatchObject({
        status: 422,
        json: { error: "invalid_authenticity" },
      })
    // Derrière un serveur de développement, l'origine change ; la parole du navigateur suffit.
    expect((await send({ Origin: "http://localhost:5173", "Sec-Fetch-Site": "same-origin" })).status).toBe(200)
    const app = await testApp(probe)
    const bare = (headers: Record<string, string>) => app.request("http://localhost/api/probe", { method: "POST", headers, body: "{}" })
    expect((await bare({ "Content-Type": "application/json" })).status).toBe(422)
    expect((await bare({ "Content-Type": "application/json", [REQUEST_HEADER]: "1" })).status).toBe(200)
    expect((await bare({ "Content-Type": "application/json", "Sec-Fetch-Site": "same-origin" })).status).toBe(200)
  })

  it("ni formulaire HTML ni texte ; le multipart seulement avec notre en-tête", async () => {
    expect((await send({ "Content-Type": "application/x-www-form-urlencoded" })).status).toBe(415)
    expect((await send({ "Content-Type": "text/plain" })).status).toBe(415)
    expect((await send({}, upload({ a: "1" }))).status).toBe(200)
    const app = await testApp(probe)
    const reply = await app.request("http://localhost/api/probe", {
      method: "POST",
      headers: { Origin: "http://localhost" },
      body: upload({ a: "1" }),
    })
    expect(reply.status).toBe(415)
  })

  it("aucune réponse n'ouvre l'API à une autre origine", async () => {
    const app = await testApp(probe)
    const reply = await app.request("http://localhost/api/probe", {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" },
    })
    expect(reply.headers.get("Access-Control-Allow-Origin")).toBeNull()
  })
})

describe("moteurs de recherche (ADR-0074)", () => {
  it.each([
    ["lnclass.com", null],
    ["www.lnclass.com", null],
    ["app-staging.lnclass.com", "noindex, nofollow"],
    ["applnclassapp-staging-b274.up.railway.app", "noindex, nofollow"],
    ["www.example.com", "noindex, nofollow"],
  ])("%s : %s", async (host, expected) => {
    for (const path of ["/api/probe", "/api/absent"])
      expect((await visitor().get(path, on(host))).headers.get("X-Robots-Tag"), path).toBe(expected)
  })
})

describe("production", () => {
  it("HSTS sur chaque réponse, rien en local", async () => {
    expect((await visitor().get("/api/probe")).headers.get("Strict-Transport-Security")).toBeNull()
    inProduction()
    expect((await visitor().get("/api/probe", on("lnclass.app"))).headers.get("Strict-Transport-Security")).toBe(
      "max-age=63072000; includeSubDomains",
    )
  })

  it("un hôte inconnu est refusé, même annoncé par le proxy ; /up répond toujours", async () => {
    inProduction()
    for (const host of ["lnclass.app", "www.lnclass.app:443", "app-staging.lnclass.com"])
      expect((await visitor().get("/api/probe", on(host))).status, host).toBe(200)
    expect((await visitor().get("/api/probe", on("evil.example.org"))).status).toBe(403)
    expect((await visitor().get("/api/probe", on("lnclass.app", { "X-Forwarded-Host": "evil.example.org" }))).status).toBe(403)
    expect((await visitor().get("/up", on("web"))).status).toBe(200)
  })

  it("derrière le proxy, notre page est en HTTPS", async () => {
    inProduction()
    const write = (origin: string) => visitor().post("/api/probe", {}, on("lnclass.app", { Origin: origin }))
    expect((await write("https://lnclass.app")).status).toBe(200)
    expect((await write("http://lnclass.app")).status).toBe(422)
  })
})

describe("environnement de PR (ADR-0108)", () => {
  const PR = { PR_BASE_ENVIRONMENT: "Develop", RAILWAY_ENVIRONMENT_NAME: "lnclass-pr-276" }
  const basic = (password: string) => ({ Authorization: `Basic ${Buffer.from(`anyone:${password}`).toString("base64")}` })
  const status = async (path: string, headers: Record<string, string> = {}) =>
    (await visitor().get(path, on("lnclass.app", headers))).status

  it("fermé par son mot de passe, sauf /up, quel que soit le nom donné", async () => {
    inProduction({ ...PR, PR_ACCESS_PASSWORD: "secret" })
    const refused = await visitor().get("/api/probe", on("lnclass.app"))
    expect([refused.status, refused.headers.get("WWW-Authenticate")]).toEqual([401, 'Basic realm="Lnclass PR"'])
    expect(refused.text).not.toContain("ok")
    expect(await status("/api/probe", basic("wrong"))).toBe(401)
    expect(await status("/api/probe", basic("secret"))).toBe(200)
    expect(await status("/up")).toBe(200)
    expect(await status("/api/probe", { Authorization: "Basic !!!not-base64" })).toBe(401)
    expect(await status("/api/probe", { Authorization: "Bearer secret" })).toBe(401)
  })

  it.each([undefined, "", "  "])("sans mot de passe réglé (%j), tout est refusé sauf /up", async (password) => {
    inProduction({ ...PR, ...(password !== undefined && { PR_ACCESS_PASSWORD: password }) })
    for (const headers of [{}, basic(""), basic("anything"), basic("  ")])
      expect(await status("/api/probe", headers as Record<string, string>)).toBe(401)
    expect(await status("/up")).toBe(200)
  })

  it("une réponse publique repart privée ; les autres restent telles quelles", async () => {
    inProduction({ ...PR, PR_ACCESS_PASSWORD: "secret" })
    const cache = async (path: string) => (await visitor().get(path, on("lnclass.app", basic("secret")))).headers.get("Cache-Control")
    expect(await cache("/api/probe/public")).toBe("private, max-age=31536000")
    expect(await cache("/api/probe")).toBe("max-age=0, private, must-revalidate")
  })
})
