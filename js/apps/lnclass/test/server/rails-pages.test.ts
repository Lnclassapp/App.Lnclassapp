import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { cookieJar, csrfToken, ensureCsrfSecret, formCsrfToken, newSession, SESSION_COOKIE, writeSession } from "@lnclass/rails-compat"
import { beforeAll, describe, expect, it } from "vitest"
import { keys } from "#server/config.ts"
import type { Router } from "#server/http/env.ts"
import { FLASH_COOKIE, readFlash } from "#web/lib/flash.ts"
import { type Client, signInAs, testApp, visitor, withDatabase } from "../support/index.ts"

withDatabase()
let app: Router
beforeAll(async () => {
  app = await testApp()
})

const HTML = "text/vnd.turbo-stream.html, text/html, application/xhtml+xml"
const FORM = "application/x-www-form-urlencoded"

/** Une page servie par Rails avant la bascule : sa session porte un secret, ses scripts et ses formulaires le jeton. */
function fromRails(client: Client = visitor()) {
  const { session, secret } = ensureCsrfSecret(newSession())
  client.cookies.set(SESSION_COOKIE, writeSession(cookieJar(keys()), session))
  const send = (method: string, path: string, body: string | FormData | undefined, headers: Record<string, string>) =>
    app.request(path, {
      method,
      ...(body !== undefined && { body }),
      headers: {
        Cookie: [...client.cookies].map(([name, value]) => `${name}=${value}`).join("; "),
        Origin: "http://localhost",
        "Sec-Fetch-Site": "same-origin",
        ...headers,
      },
    })
  const script = (path: string, body: object | undefined, headers: Record<string, string> = {}) =>
    send("POST", path, body && JSON.stringify(body), {
      Accept: "application/json",
      ...(body && { "Content-Type": "application/json" }),
      "X-CSRF-Token": csrfToken(secret),
      ...headers,
    })
  const form = (method: string, path: string, fields: Record<string, string>, headers: Record<string, string> = {}) =>
    send(method, path, new URLSearchParams(fields).toString(), { Accept: HTML, "Content-Type": FORM, ...headers })
  return { secret, send, script, form }
}

const messageOf = (reply: Response) =>
  readFlash(reply.headers.get("Set-Cookie")?.match(new RegExp(`${FLASH_COOKIE}=[^;]+`))?.[0] ?? null)[0]
const answer = (reply: Response) => [reply.status, reply.headers.get("Location")]
const sessions = async () => (await db().selectFrom("sessions").selectAll().execute()).length

const SCRIPTS = ["/offline_copies", "/push_subscriptions", "/analytics/presence"]

describe("scripts de Rails", () => {
  it(
    "les adresses sans /api répondent comme en Rails",
    inRollback(async () => {
      const { script } = fromRails(await signInAs("student"))
      const copies = await script("/offline_copies", { copies: [] })
      expect([copies.status, await copies.json()]).toEqual([200, { results: [] }])
      expect((await script("/offline_copies", { copies: "x" })).status).toBe(422)
      expect((await script("/push_subscriptions", { endpoint: "" })).status).toBe(422)
      expect((await script("/analytics/presence", undefined)).status).toBe(204)
      const event = await script("/analytics/browser-events", { name: "inconnu" })
      expect(event.status).toBe(422)
    }),
  )

  it(
    "sans jeton, avec un jeton d'une autre session ou venues d'ailleurs : 422, rien n'est lu",
    inRollback(async () => {
      const client = await signInAs("student")
      const { script } = fromRails(client)
      const foreign = csrfToken(ensureCsrfSecret(newSession()).secret)
      for (const path of SCRIPTS) {
        for (const headers of [{ "X-CSRF-Token": "" }, { "X-CSRF-Token": foreign }, { "Sec-Fetch-Site": "cross-site" }])
          expect((await script(path, {}, headers)).status, `${path} ${JSON.stringify(headers)}`).toBe(422)
        expect((await script(path, {}, { "Content-Type": "text/plain" })).status, path).toBe(415)
      }
    }),
  )

  it("une mesure du programme d'arrière-plan n'a pas de jeton ; une autre origine reste refusée", async () => {
    const { script } = fromRails()
    const opened = (headers: Record<string, string>) =>
      script("/analytics/browser-events", { name: "inconnu" }, { "X-CSRF-Token": "", ...headers })
    const errors = [await (await opened({})).text(), await (await opened({ "Sec-Fetch-Site": "cross-site" })).text()]
    expect(errors[0]).not.toContain("invalid_authenticity")
    expect(errors[1]).toContain("invalid_authenticity")
  })

  it("session finie : un renvoi vers la connexion, que le script de Rails lit comme « à renvoyer plus tard »", async () => {
    expect(answer(await fromRails().script("/offline_copies", { copies: [] }))).toEqual([302, "/login"])
  })

  it("/api ne prend toujours ni formulaire ni jeton à la place de l'origine", async () => {
    const { form, script, secret } = fromRails()
    expect((await form("POST", "/api/session", { authenticity_token: csrfToken(secret) })).status).toBe(415)
    expect((await script("/api/offline_copies", {}, { "Sec-Fetch-Site": "cross-site" })).status).toBe(422)
  })
})

describe("formulaires de Rails", () => {
  it(
    "« Se déconnecter » ferme la session : _method, DELETE de Turbo, jeton du formulaire ou de l'en-tête",
    inRollback(async () => {
      const ways = [
        (page: ReturnType<typeof fromRails>) =>
          page.form("POST", "/session", {
            _method: "delete",
            authenticity_token: formCsrfToken(page.secret, { action: "/session", method: "delete" }),
          }),
        (page: ReturnType<typeof fromRails>) =>
          page.form("DELETE", "/session", { _method: "delete" }, { "X-CSRF-Token": csrfToken(page.secret) }),
      ]
      for (const leave of ways) {
        const page = fromRails(await signInAs("student"))
        const before = await sessions()
        const reply = await leave(page)
        expect(answer(reply)).toEqual([303, "/"])
        expect(messageOf(reply)?.kind).toBe("notice")
        expect(await sessions()).toBe(before - 1)
      }
    }),
  )

  it(
    "sans jeton valable, la session reste ouverte et l'écran se recharge",
    inRollback(async () => {
      const { form } = fromRails(await signInAs("student"))
      const before = await sessions()
      const reply = await form("POST", "/session", { _method: "delete" }, { Referer: "http://localhost/students" })
      expect(answer(reply)).toEqual([303, "/students"])
      expect(await sessions()).toBe(before)
    }),
  )

  it("tout autre formulaire recharge l'écran d'où il part, avec un message, sans rien écrire", async () => {
    const { form, send } = fromRails()
    const Referer = "http://localhost/courses/svt?tab=2"
    const reply = await form("PATCH", "/courses/svt", { title: "x" }, { Referer })
    expect(answer(reply)).toEqual([303, "/courses/svt?tab=2"])
    expect(messageOf(reply)?.message).toContain("Rien n'a été enregistré")
    const file = new FormData()
    file.set("photo", new Blob(["x"]), "x.png")
    expect(answer(await send("POST", "/account/photo", file, { Accept: HTML, Referer }))).toEqual([303, "/courses/svt?tab=2"])
    // La connexion n'est pas une déconnexion : rien n'est lu du mot de passe.
    expect(answer(await form("POST", "/session", { pin: "0000" }, { Referer: "http://localhost/login" }))).toEqual([303, "/login"])
  })

  it("jamais vers un autre site : sans page de départ à nous, l'adresse demandée", async () => {
    const { form } = fromRails()
    for (const [referer, location] of [
      ["", "/groups"],
      ["pas une adresse", "/groups"],
      ["https://ailleurs.test/piege", "/groups"],
      ["http://localhost//ailleurs.test/piege", "/ailleurs.test/piege"],
    ])
      expect(answer(await form("POST", "/groups", {}, { Referer: referer as string })), referer).toEqual([303, location])
    expect(answer(await form("POST", "//ailleurs.test/x", {}))).toEqual([303, "/ailleurs.test/x"])
    expect((await form("POST", "/groups", {}, { "Sec-Fetch-Site": "cross-site", Origin: "https://ailleurs.test" })).status).toBe(422)
  })

  it("un script qui attend une réponse reçoit un refus, jamais un écran pris pour un succès", async () => {
    const { form, script } = fromRails()
    for (const Accept of ["application/json", "*/*"]) expect((await form("PATCH", "/copies/1", {}, { Accept })).status, Accept).toBe(415)
    expect((await script("/adresse/inconnue", {})).status).toBe(404)
  })
})
