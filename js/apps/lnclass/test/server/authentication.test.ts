import { createHmac } from "node:crypto"
import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { secretDigestKey } from "#server/config.ts"
import {
  clearKnownDeviceToken,
  knownDeviceToken,
  redirectToHome,
  rememberDeviceAccount,
  rememberKnownDeviceToken,
  startSession,
  terminateSession,
} from "#server/http/authentication.ts"
import type { Router } from "#server/http/env.ts"
import { open, roles, sessionOnly, signedIn, team } from "#server/http/guards.ts"
import { clientFor, expectRights, signInAs, testApp, visitor, withDatabase } from "../support/index.ts"

withDatabase()
const digestOf = (token: string): string => createHmac("sha256", secretDigestKey()).update(token).digest("hex")
const travel = (ms: number): void => void vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms })
const MINUTE = 60_000
const HOUR = 60 * MINUTE

const probe = (router: Router): void => {
  router.get("/api/probe/unguarded", (c) => c.json({ ok: true }))
  router.get("/api/probe/open", open(), (c) => c.json({ role: c.var.actor?.role ?? null }))
  router.get("/api/probe/session", sessionOnly(), (c) => c.json({ user: c.var.session.userId }))
  router.get("/api/probe/any", signedIn(), (c) => c.json({ role: c.var.actor.role }))
  router.get("/api/probe/pending", signedIn({ pending: true }), (c) => c.json({ role: c.var.actor.role }))
  router.get("/api/probe/staff", roles("teacher", "school_admin"), (c) => c.json({ ok: true }))
  router.get("/api/probe/team", team(), (c) => c.json({ ok: true }))
  router.get("/api/probe/home", sessionOnly(), (c) => redirectToHome(c, { notice: "Bienvenue" }))
  router.post("/api/probe/sign-in/:token", open(), async (c) => {
    await startSession(c, c.req.param("token"))
    return c.json({ actor: c.var.actor?.userId ?? null })
  })
  router.post("/api/probe/sign-out", sessionOnly(), async (c) => {
    await terminateSession(c)
    return c.json({ actor: c.var.actor })
  })
  router.get("/api/probe/device", open(), (c) => c.json({ token: knownDeviceToken(c) }))
  router.post("/api/probe/device/:token", open(), (c) => {
    rememberKnownDeviceToken(c, c.req.param("token"))
    return c.json({ token: knownDeviceToken(c) })
  })
  router.delete("/api/probe/device", open(), (c) => {
    clearKnownDeviceToken(c)
    return c.json({ token: knownDeviceToken(c) })
  })
  router.post("/api/probe/remember", sessionOnly(), async (c) => {
    await rememberDeviceAccount(c)
    return c.json({ token: knownDeviceToken(c) })
  })
}
beforeAll(() => testApp(probe))
afterEach(() => void vi.useRealTimers())

describe("session", () => {
  it(
    "un visiteur sans session est renvoyé à la connexion",
    inRollback(async () => {
      expect(await visitor().get("/api/probe/pending")).toMatchObject({ status: 401, json: { redirect: "/login" } })
    }),
  )

  it(
    "un cookie falsifié, ou d'un jeton inconnu, n'est pas une session",
    inRollback(async () => {
      const client = visitor()
      client.cookies.set("session_token", "forged")
      expect((await client.get("/api/probe/pending")).status).toBe(401)
      client.sign("session_token", "inconnu")
      expect((await client.get("/api/probe/pending")).status).toBe(401)
    }),
  )

  it(
    "la session d'un élève finit après 30 jours sans activité, et sa ligne disparaît",
    inRollback(async () => {
      const client = await signInAs("student")
      travel(30 * 24 * HOUR + MINUTE)
      expect((await client.get("/api/probe/pending")).status).toBe(401)
      expect(await db().selectFrom("sessions").select("id").execute()).toEqual([])
    }),
  )

  it(
    "une session active est datée et reste ouverte",
    inRollback(async () => {
      const client = await signInAs("student")
      travel(10 * MINUTE)
      expect((await client.get("/api/probe/pending")).status).toBe(200)
      const { last_seen_at } = await db().selectFrom("sessions").select("last_seen_at").executeTakeFirstOrThrow()
      expect(Math.abs(last_seen_at.getTime() - Date.now())).toBeLessThan(1000)
    }),
  )

  it(
    "une session de l'équipe finit 12 heures après son ouverture, même active",
    inRollback(async () => {
      const client = await signInAs("team")
      travel(11 * HOUR)
      expect((await client.get("/api/probe/pending")).status).toBe(200)
      travel(HOUR + 1000)
      expect((await client.get("/api/probe/pending")).status).toBe(401)
    }),
  )
})

describe("second facteur", () => {
  it(
    "non vérifié : aucune page que la sienne",
    inRollback(async () => {
      const client = await signInAs("team", {}, { isVerified: false })
      await create("totp_credentials", { user_id: client.user.id, confirmed_at: new Date() })
      for (const path of ["any", "pending", "team", "home", "unguarded"])
        expect(await client.get(`/api/probe/${path}`), path).toMatchObject({
          status: 200,
          json: { redirect: "/identity/second-factor/new" },
        })
      expect(await client.get("/api/probe/session")).toMatchObject({ status: 200, json: { user: client.user.id } })
      expect((await client.get("/api/probe/open")).json).toEqual({ role: null })
    }),
  )

  it(
    "absent : renvoyé à son activation",
    inRollback(async () => {
      const client = await signInAs("team", {}, { isVerified: false })
      expect((await client.get("/api/probe/team")).json).toEqual({ redirect: "/identity/second-factor/enrollment/new" })
    }),
  )
})

describe("gardes", () => {
  it(
    "une route sans garde exige la connexion",
    inRollback(async () => {
      await expectRights("GET /api/probe/unguarded", { visitor: 401, student: 200, teacher: 200, school_admin: 200, team: 200 })
    }),
  )

  it(
    "un rôle hors de la liste reçoit 403, un rôle de la liste passe",
    inRollback(async () => {
      await expectRights("GET /api/probe/staff", { visitor: 401, student: 403, teacher: 200, school_admin: 200, team: 403 })
      await expectRights("GET /api/probe/team", { visitor: 401, student: 403, teacher: 403, school_admin: 403, team: 200 })
      await expectRights("GET /api/probe/open", { visitor: 200, student: 200 })
      expect(await db().selectFrom("users").select("id").execute()).toEqual([])
    }),
  )

  it(
    "un enseignant sans établissement n'atteint que l'écran d'attente",
    inRollback(async () => {
      const client = await signInAs("teacher", {}, { schoolId: null })
      for (const path of ["any", "staff", "team"])
        expect((await client.get(`/api/probe/${path}`)).json, path).toEqual({ redirect: "/account/pending" })
      expect((await client.get("/api/probe/pending")).json).toEqual({ role: "teacher" })
    }),
  )

  it(
    "chaque rôle a son accueil",
    inRollback(async () => {
      const homes = { student: "/students", teacher: "/teachers", school_admin: "/school-admin/classrooms", team: "/teams" } as const
      for (const [role, redirect] of Object.entries(homes))
        expect((await (await signInAs(role as keyof typeof homes)).get("/api/probe/home")).json, role).toEqual({
          redirect,
          flash: { kind: "notice", message: "Bienvenue" },
        })
    }),
  )
})

describe("connexion et déconnexion", () => {
  it(
    "le cookie de session est signé, httponly et lax, l'identifiant de session change, l'appareil est retenu",
    inRollback(async () => {
      const user = await create("users", { role: "student" })
      const now = new Date()
      await create("sessions", { user_id: user.id, token_digest: digestOf("jeton"), created_at: now, last_seen_at: now })
      const client = visitor()
      const reply = await client.post("/api/probe/sign-in/jeton")
      expect(reply.json).toEqual({ actor: user.id })
      const cookies = reply.headers.getSetCookie()
      const session = cookies.find((cookie) => cookie.startsWith("session_token=")) ?? ""
      expect(session).toMatch(/^session_token=[^;]+--/)
      expect(session).toMatch(/httponly; samesite=lax/i)
      expect(session).not.toContain("jeton")
      expect(cookies.some((cookie) => cookie.startsWith("_app_lnclassapp_session="))).toBe(true)
      expect((await client.get("/api/probe/session")).json).toEqual({ user: user.id })
      expect(await db().selectFrom("known_device_accounts").select("user_id").execute()).toEqual([{ user_id: user.id }])
    }),
  )

  it(
    "le jeton d'appareil change à chaque connexion, l'appareil garde ses comptes ; l'équipe non vérifiée n'est pas retenue",
    inRollback(async () => {
      const client = await signInAs("student")
      const first = (await client.post<{ token: string }>("/api/probe/remember")).json.token
      const other = await signInAs("student")
      other.sign("device_token", first)
      const second = (await other.post<{ token: string }>("/api/probe/remember")).json.token
      expect(second).not.toBe(first)
      const devices = await db().selectFrom("known_devices").select("token_digest").execute()
      expect(devices).toEqual([{ token_digest: digestOf(second) }])
      const unverified = await signInAs("team", {}, { isVerified: false })
      expect((await unverified.post("/api/probe/remember")).json).toEqual({ token: null })
      expect(await db().selectFrom("known_device_accounts").select("id").execute()).toHaveLength(2)
    }),
  )

  it(
    "la déconnexion ferme la ligne, efface le cookie et vide le cache du navigateur",
    inRollback(async () => {
      const client = await signInAs("student")
      const reply = await client.post("/api/probe/sign-out")
      expect(reply.headers.get("Clear-Site-Data")).toBe('"cache"')
      expect(client.cookies.has("session_token")).toBe(false)
      expect(await db().selectFrom("sessions").select("id").execute()).toEqual([])
      expect((await client.get("/api/probe/any")).status).toBe(401)
    }),
  )

  it(
    "deux appareils d'un même compte ont chacun leur session",
    inRollback(async () => {
      const first = await signInAs("student")
      const second = await clientFor(first.user)
      await first.post("/api/probe/sign-out")
      expect((await second.get("/api/probe/any")).status).toBe(200)
    }),
  )
})

describe("cookie d'appareil", () => {
  it("absent, falsifié ou vide : aucun jeton", async () => {
    const client = visitor()
    expect((await client.get("/api/probe/device")).json).toEqual({ token: null })
    client.cookies.set("device_token", "forged-value")
    expect((await client.get("/api/probe/device")).json).toEqual({ token: null })
    client.sign("device_token", " ")
    expect((await client.get("/api/probe/device")).json).toEqual({ token: null })
  })

  it("signé, httponly, lax, un an ; relu ensuite", async () => {
    const client = visitor()
    const reply = await client.post("/api/probe/device/secret-token")
    const [cookie = ""] = reply.headers.getSetCookie()
    expect(cookie).toMatch(/^device_token=.+; httponly; samesite=lax$/i)
    expect(cookie).not.toContain("secret-token")
    const expires = Date.parse(cookie.match(/expires=([^;]+)/)?.[1] ?? "")
    expect(Math.abs(expires - Date.now() - 365.25 * 24 * HOUR)).toBeLessThan(24 * HOUR)
    expect((await client.get("/api/probe/device")).json).toEqual({ token: "secret-token" })
  })

  it("effacer supprime le cookie", async () => {
    const client = visitor()
    client.cookies.set("device_token", "x")
    const reply = await client.delete("/api/probe/device")
    expect(reply.headers.getSetCookie()[0]).toMatch(/^device_token=;/)
    expect(client.cookies.has("device_token")).toBe(false)
  })
})
