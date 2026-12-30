import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { orErrorPage } from "#server/api/shared/error-page.ts"
import shell from "#server/api/shared/shell.routes.ts"
import { terminateSession } from "#server/http/authentication.ts"
import type { Router } from "#server/http/env.ts"
import { recordInviteOpened, recordSignupStarted, registrationOrigin } from "#server/http/growth.ts"
import { open, signedIn } from "#server/http/guards.ts"
import { captureLogs } from "#server/http/log.ts"
import type { PageContext } from "#server/http/pages.ts"
import { alsoAtRailsPath, secret } from "#server/http/protection.ts"
import { forbidden, notFound } from "#server/http/responses.ts"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"
import { type Client, events, signInAs, testApp, visitor, withDatabase } from "../support/index.ts"

withDatabase()
const BOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"
const VISIT_LIMIT = 60
const DAY = 86_400_000
const MINUTE = 60_000
const HTML = { "Content-Type": "text/html; charset=utf-8" }

const probe = (router: Router): void => {
  shell(router)
  router.get("/api/probe/signup", open(), async (c) => {
    await recordSignupStarted(c, { role: "student", flow: "entry" })
    return c.json({ origin: registrationOrigin(c)?.source ?? null })
  })
  router.get("/api/probe/invite/:token", open(), async (c) => {
    await recordInviteOpened(c, { kind: "teacher", token: c.req.param("token") })
    return c.json({})
  })
  router.get("/api/probe/me", signedIn(), (c) => c.json({ id: c.var.actor.userId }))
  router.post("/api/probe/sign-out", signedIn(), async (c) => {
    await terminateSession(c)
    return c.json({})
  })
  router.get("/api/probe/long", open(), (c) => c.json({ text: "é".repeat(5000) }))
  router.get("/api/probe/crash", open(), () => {
    throw new Error("panne")
  })
  router.get("/api/accounts/:id/photo", open(), alsoAtRailsPath(), (c, next) => orErrorPage(c, next, forbidden(c)))
  router.get("/api/blog/images/:id", open(), alsoAtRailsPath(), (c, next) => orErrorPage(c, next, notFound(c)))
  router.get("/api/probe/secret", open(), secret(), (c) => c.json({ code: "x" }))
}

/** Rejette : une annulation qui échoue ne change pas la réponse. */
const abandoned = vi.fn<(path: string) => Promise<void>>(() => Promise.reject(new Error("annulation impossible")))

/** Le rendu des pages, réduit à ce que chaque test demande : ?api=/api/… appelle l'API comme le ferait l'écran. */
async function render(request: Request, { apiFetch, nonce }: PageContext): Promise<Response> {
  const url = new URL(request.url)
  if (url.pathname === "/absente") return new Response("", { status: 404, headers: HTML })
  // Comme le cadre : une adresse sans écran, ou le refus que l'API lui rend.
  if (/^\/(accounts|blog\/images)\//.test(url.pathname)) {
    const { status } = await apiFetch("/api/probe/long")
    return new Response(`<h1>${status}</h1>`, { status: status === 200 ? 404 : status, headers: HTML })
  }
  if (url.pathname.startsWith("/abandon/")) {
    await apiFetch("/api/probe/crash")
    const body = new ReadableStream({ cancel: () => abandoned(url.pathname) })
    return new Response(body, { status: Number(url.pathname.split("/")[2]), headers: HTML })
  }
  if (url.pathname === "/ailleurs") return new Response(null, { status: 302, headers: { ...HTML, Location: "/login" } })
  if (url.pathname === "/longue") {
    const { text } = (await (await apiFetch("/api/probe/long")).json()) as { text: string }
    return new Response(null, { status: 302, headers: { Location: `/${text.length}` } })
  }
  const path = url.searchParams.get("api")
  const reply = path ? await apiFetch(path) : null
  return new Response(`<p nonce="${nonce}">${reply ? `${reply.status} ${await reply.text()}` : ""}</p>`, { headers: HTML })
}
beforeEach(() => testApp(probe, { pages: render }))
afterEach(() => void vi.useRealTimers())

const visits = () => events("visit_landed")
const freeze = (now: number = Date.now()): void => void vi.useFakeTimers({ toFake: ["Date"], now })
const originCookie = (headers: Headers): string => headers.getSetCookie().find((cookie) => cookie.startsWith("lnc_origin=")) ?? ""
const expiry = (cookie: string): number => Date.parse(cookie.match(/expires=([^;]+)/i)?.[1] ?? "")

it(
  "une longue réponse de l'API reste lisible par la page quand le navigateur accepte gzip",
  inRollback(async () => {
    const reply = await visitor().get("/longue", { headers: { "Accept-Encoding": "gzip" } })
    expect(reply.headers.get("Location")).toBe("/5000")
  }),
)

it(
  "après une déconnexion, la prochaine page réussie, et elle seule, demande à vider le cache ; aucune page ne le vide elle-même",
  inRollback(async () => {
    const client = await signInAs("student")
    await client.post("/api/probe/sign-out")
    const pages = []
    for (const path of ["/absente", "/ailleurs", "/?api=/api/shell", "/?api=/api/shell"]) pages.push(await client.get(path))
    expect(pages.map(({ headers }) => headers.get("Clear-Site-Data"))).toEqual([null, null, null, null])
    expect(pages.slice(2).map(({ text }) => /clearCache\W+(true|false)/.exec(text)?.[1])).toEqual(["true", "false"])
  }),
)

it(
  "la page que remplace une page d'erreur est abandonnée : son rendu ne reste pas en mémoire",
  inRollback(async () => {
    captureLogs(() => {})
    const paths = ["/abandon/404", "/abandon/400", "/abandon/500", "/abandon/503"]
    for (const path of paths) expect((await visitor().get(path)).status, path).toBe(Number(path.slice(-3)))
    captureLogs(null)
    expect(abandoned.mock.calls.flat()).toEqual(paths)
  }),
)

it(
  "un fichier refusé, ouvert dans un navigateur : la page de l'application, en 403, dont le cadre reçoit le refus",
  inRollback(async () => {
    const page = await visitor().get("/accounts/abc/photo", { headers: { Accept: "text/html" } })
    expect([page.status, page.text]).toEqual([403, "<h1>403</h1>"])
  }),
)

it(
  "une image de blog absente n'est pas une arrivée : 404 sans cookie d'origine ni visite",
  inRollback(async () => {
    const page = await visitor().get("/blog/images/absente", { headers: { Accept: "text/html" } })
    expect([page.status, originCookie(page.headers)]).toEqual([404, ""])
    // La même absence ailleurs pose le cookie : c'est bien l'adresse qui compte.
    expect(originCookie((await visitor().get("/absente")).headers)).not.toBe("")
  }),
)

it.each(["gzip", "identity"])("HEAD (%s) : la page rendue pour rien est abandonnée aussi", (encoding) =>
  inRollback(async () => {
    captureLogs(() => {})
    const app = await testApp(probe, { pages: render })
    abandoned.mockClear()
    const reply = await app.request("/abandon/200", { method: "HEAD", headers: { "Accept-Encoding": encoding } })
    captureLogs(null)
    expect([reply.status, reply.body, abandoned.mock.calls.flat()]).toEqual([200, null, ["/abandon/200"]])
  })(),
)

describe("arrivée d'un visiteur", () => {
  it(
    "la première visite écrit sa source, sa campagne et sa page, et pose le cookie signé",
    inRollback(async () => {
      const client = visitor()
      expect((await client.get("/?utm_source=WhatsApp&utm_campaign=bac_pilote")).status).toBe(200)
      const [event, ...others] = await visits()
      expect(others).toEqual([])
      expect(event).toMatchObject({ user_id: null, properties: { source: "whatsapp", campaign: "bac_pilote", page: "homepage#index" } })
      expect(event?.visitor_id).toMatch(/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/)
      expect(client.cookies.get("lnc_origin")).toBeTruthy()
    }),
  )

  it(
    "au-delà du plafond par adresse, la page s'affiche mais plus rien ne s'écrit, API comprise",
    inRollback(async () => {
      freeze()
      for (let index = 0; index < VISIT_LIMIT; index++) await visitor().get("/student/entry/new?api=/api/probe/signup")
      expect(await visits()).toHaveLength(VISIT_LIMIT)
      expect(await events("signup_started")).toHaveLength(VISIT_LIMIT)
      expect((await visitor().get("/student/entry/new?api=/api/probe/signup")).status).toBe(200)
      await visitor().get("/invitation?api=/api/probe/invite/0a1b2c3d4e5f")
      expect(await visits()).toHaveLength(VISIT_LIMIT)
      expect(await events("signup_started")).toHaveLength(VISIT_LIMIT)
      expect(await events("invite_opened")).toEqual([])
    }),
  )

  it(
    "src vaut utm_source ; une étiquette inconnue est « unknown », aucune est « direct », la dernière compte",
    inRollback(async () => {
      const client = visitor()
      const paths = ["/?src=tiktok", "/?utm_source=inconnu", "/", "/?utm_source=facebook&utm_source=ecole", "/?utm_source[]=tiktok"]
      for (const [index, path] of paths.entries()) {
        freeze(Date.UTC(2026, 2, 1, 9) + index * 31 * MINUTE)
        await client.get(path)
      }
      expect((await visits()).map(({ properties }) => (properties as { source: string }).source)).toEqual([
        "tiktok",
        "unknown",
        "direct",
        "ecole",
        "unknown",
      ])
    }),
  )

  it(
    "le cookie est HttpOnly, SameSite=Lax et vit 400 jours",
    inRollback(async () => {
      freeze(Date.UTC(2026, 2, 1, 9))
      const cookie = originCookie((await visitor().get("/?utm_source=whatsapp")).headers)
      expect(cookie).toMatch(/httponly; samesite=lax/i)
      expect(expiry(cookie)).toBe(Date.now() + 400 * DAY)
    }),
  )

  it(
    "il garde la première source, et chaque visite repousse son échéance",
    inRollback(async () => {
      const client = visitor()
      const first = Date.UTC(2026, 2, 1, 9)
      freeze(first)
      await client.get("/?utm_source=whatsapp")
      freeze(first + 190 * DAY)
      expect(expiry(originCookie((await client.get("/?utm_source=facebook")).headers))).toBe(first + 590 * DAY)
      const seen = await visits()
      expect(seen.map(({ properties }) => (properties as { source: string }).source)).toEqual(["whatsapp", "facebook"])
      expect(new Set(seen.map((event) => event.visitor_id)).size).toBe(1)
      freeze(first + 191 * DAY)
      await client.get("/student/entry/new?api=/api/probe/signup")
      expect((await events("signup_started")).map(({ properties }) => properties)).toEqual([{ source: "whatsapp", flow: "entry" }])
    }),
  )

  it(
    "une visite par visiteur et par demi-heure",
    inRollback(async () => {
      const client = visitor()
      const start = Date.UTC(2026, 2, 1, 9)
      freeze(start)
      await client.get("/")
      await client.get("/student/entry/new")
      expect(await visits()).toHaveLength(1)
      freeze(start + 31 * MINUTE)
      await client.get("/")
      expect(await visits()).toHaveLength(2)
    }),
  )

  it.each([{ v: "not-a-uuid" }, { t: 20_260_301 }, { t: "2026-02-31" }, { s: "inventée" }, { c: "<script>" }])(
    "un cookie d'une autre forme (%j) est remplacé, jamais cru",
    (forged) =>
      inRollback(async () => {
        const client = visitor()
        const v = "11111111-2222-4333-8444-555555555555"
        client.sign("lnc_origin", { v, s: "whatsapp", c: null, t: "2026-03-01", ...forged })
        await client.get("/?utm_source=facebook&api=/api/probe/signup")
        const [event] = await visits()
        expect(event?.visitor_id).not.toBe(v)
        expect(await events("signup_started")).toMatchObject([{ properties: { source: "facebook" } }])
      })(),
  )

  it(
    "un robot déclaré n'écrit rien et ne reçoit pas de cookie",
    inRollback(async () => {
      const client = visitor()
      for (const path of ["/?utm_source=whatsapp", "/x?api=/api/probe/signup", "/x?api=/api/probe/invite/abc"])
        expect((await client.get(path, { headers: { "User-Agent": BOT } })).status).toBe(200)
      expect(await db().selectFrom("analytics_events").select("id").execute()).toEqual([])
      expect(client.cookies.has("lnc_origin")).toBe(false)
    }),
  )

  it(
    "ni préchargement, ni lecture non HTML, ni écriture, ni compte connecté",
    inRollback(async () => {
      await visitor().get("/", { headers: { "Sec-Purpose": "prefetch" } })
      expect((await visitor().get("/", { headers: { Accept: "application/json" } })).status).toBe(404)
      await visitor().post("/", {})
      await (await signInAs("student")).get("/students")
      expect(await visits()).toEqual([])
    }),
  )

  it(
    "une page absente ou une redirection n'écrit rien",
    inRollback(async () => {
      expect((await visitor().get("/absente")).status).toBe(404)
      expect((await visitor().get("/ailleurs")).status).toBe(302)
      expect(await visits()).toEqual([])
    }),
  )

  it(
    "un journal en panne ne casse jamais la page",
    inRollback(async () => {
      const record = vi.spyOn(EventLogRepository.prototype, "record").mockResolvedValue(false)
      expect((await visitor().get("/")).status).toBe(200)
      expect(record).toHaveBeenCalledOnce()
      record.mockRestore()
    }),
  )

  it(
    "le jeton d'une invitation n'est jamais écrit",
    inRollback(async () => {
      const client = visitor()
      await client.get("/x?api=/api/probe/invite/0a1b2c3d4e5f")
      await client.get("/x?api=/api/probe/invite/0a1b2c3d4e5f")
      const opened = await events("invite_opened")
      expect(opened).toHaveLength(1)
      expect(JSON.stringify(opened)).not.toContain("0a1b2c3d4e5f")
    }),
  )
})

describe("ouverture de l'application installée (ADR-0082)", () => {
  const opened = (id: number) =>
    db().selectFrom("users").select(["app_opened_at", "android_opened_at"]).where("id", "=", id).executeTakeFirstOrThrow()
  const openedAt = async (id: number) => (await opened(id)).app_opened_at

  it.each(["student", "teacher"] as const)("?source=app date le compte (%s)", (role) =>
    inRollback(async () => {
      const client = await signInAs(role)
      const now = Math.floor(Date.now() / 1000) * 1000
      freeze(now)
      expect((await client.get("/students?source=app")).status).toBe(200)
      expect((await openedAt(client.user.id))?.getTime()).toBe(now)
    })(),
  )

  it(
    "sans le paramètre, avec un autre, ou « android » hors de la coque : rien",
    inRollback(async () => {
      const client = await signInAs("student")
      for (const query of ["", "?source=other", "?source=android"]) expect((await client.get(`/students${query}`)).status).toBe(200)
      expect(await opened(client.user.id)).toEqual({ app_opened_at: null, android_opened_at: null })
      const shell = "Chrome/120.0 Mobile Hotwire Native Android; LnclassStudentAndroid/1.0"
      await client.get("/students?source=android", { headers: { "User-Agent": shell } })
      expect(await opened(client.user.id)).toEqual({ app_opened_at: null, android_opened_at: expect.any(Date) })
    }),
  )

  it(
    "un visiteur n'écrit rien",
    inRollback(async () => {
      const { id } = await create("users", { role: "student" })
      await visitor().get("/students?source=app")
      expect(await openedAt(id)).toBeNull()
    }),
  )
})

describe("page et API dans le même processus", () => {
  it(
    "l'API voit le même compte ; le nonce de la page est celui de sa CSP",
    inRollback(async () => {
      const client = await signInAs("student")
      const reply = await client.get("/students?api=/api/probe/me")
      expect(reply.text).toContain(`200 {"id":${client.user.id}}`)
      const nonce = reply.text.match(/nonce="([^"]+)"/)?.[1]
      expect(reply.headers.get("Content-Security-Policy")).toContain(`'nonce-${nonce}'`)
      expect((await visitor().get("/students?api=/api/probe/me")).text).toContain("401")
    }),
  )

  it(
    "une page qui montre une réponse secrète ne reste dans aucun cache",
    inRollback(async () => {
      expect((await visitor().get("/students?api=/api/probe/secret")).headers.get("Cache-Control")).toBe("no-store")
      expect((await visitor().get("/students")).headers.get("Cache-Control")).toBe("max-age=0, private, must-revalidate")
    }),
  )

  it(
    "une adresse d'API inconnue répond en JSON, jamais par une page",
    inRollback(async () => {
      expect(await visitor().get("/api/absente")).toMatchObject({ status: 404, json: { error: "not_found" } })
      expect(await visits()).toEqual([])
    }),
  )
})

describe("pages gardées hors connexion", () => {
  const offline = async (client: Client, path: string) => (await client.get(path)).headers.get("Lnclass-Offline")

  it(
    "« keep » sur un 200 HTML d'un compte connecté, pour les seules pages prévues",
    inRollback(async () => {
      const client = await signInAs("student")
      expect(await offline(client, "/students")).toBe("keep")
      expect(await offline(client, "/courses/racines-carrees")).toBe("keep")
      expect(await offline(client, "/account")).toBeNull()
      expect(await offline(client, "/api/probe/me")).toBeNull()
    }),
  )

  it(
    "jamais sur une page qui montre un secret",
    inRollback(async () => {
      expect(await offline(await signInAs("student"), "/students?api=/api/probe/secret")).toBeNull()
    }),
  )

  it(
    "« forget » pour un visiteur, sur toute réponse HTML, redirection comprise, et sur elle seule",
    inRollback(async () => {
      const client = visitor()
      for (const path of ["/students", "/ailleurs"]) expect(await offline(client, path), path).toBe("forget")
      // Une adresse sans route : Rails rend sa page statique, hors du contrôleur qui pose l'en-tête.
      expect(await offline(client, "/absente")).toBeNull()
      expect(await offline(client, "/api/probe/signup")).toBeNull()
    }),
  )
})
