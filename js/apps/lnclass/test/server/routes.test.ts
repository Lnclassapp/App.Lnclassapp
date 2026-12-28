import { Hono } from "hono"
import { describe, expect, it } from "vitest"
import type { AppEnv, RoutesFile } from "#server/http/env.ts"
import { open, signedIn, team } from "#server/http/guards.ts"
import { alsoAtRailsPath, secret } from "#server/http/protection.ts"
import { railsAction } from "#server/http/rails-routes.ts"
import { collectRoutes, loadRouteFiles, routesFrom } from "#server/http/routes.ts"
import { testApp, visitor } from "../support/index.ts"

const real = collectRoutes(await loadRouteFiles())
const label = ({ method, path, file }: { method: string; path: string; file: string }): string => `${method} ${path} (${file})`

/** ADR-0031 : les réponses qui montrent un secret à usage unique, et elles seules, sont marquées secret(). Mêmes actions qu'en Rails. */
const SECRET_ACTIONS = [
  "classroom/private_study_rooms#issue", // code d'invitation et membres d'une salle privée
  "classroom/private_study_rooms#show",
  "classroom/study_room_copies#show",
  "classroom/study_room_copies#update",
  "classroom/study_room_invitations#create", // lien et accès invité
  "classroom/study_room_invitations#guest",
  "classroom/study_room_invitations#show",
  "classroom/study_room_posts#index",
  "classroom/study_room_results#show", // réponses des autres, corrigé et note privée
  "classroom/study_room_sessions#create",
  "classroom/study_room_sessions#index",
  "classroom/study_room_sessions#new",
  "classroom/study_room_sessions#show",
  "classroom/study_rooms#classroom",
  "classroom/study_rooms#show",
  "identity/pin_recovery_codes#create", // code de récupération du PIN
  "identity/second_factor_enrollments#create", // clé TOTP, QR code, codes de secours
  "identity/second_factor_enrollments#new",
  "teams/billing/card_batches#show", // planche des codes d'activation
  "teams/invitations#create",
  "teams/staff_invitations#create",
  "teams/study_room_reports#index",
]
/** « /api/salles/:id{[0-9]+} » : l'action de Rails à la même adresse. */
const actionOf = ({ method, path }: { method: string; path: string }): string | null =>
  railsAction(method, path.replace(/^\/api/, "").replace(/:\w+(\{[^/]*\})?/g, "1"))

describe("les routes de l'application", () => {
  it("chacune déclare sa garde", () => {
    expect(real.filter((route) => route.guard === null).map(label)).toEqual([])
  })

  it("aucune adresse n'est servie deux fois", () => {
    const seen = Map.groupBy(real, ({ method, path }) => `${method} ${path.replace(/:\w+/g, ":")}`)
    expect([...seen.values()].filter((routes) => routes.length > 1).map((routes) => routes.map(label))).toEqual([])
  })

  it("les réponses secrètes de Rails, et elles seules, sont marquées secret()", () => {
    const known = real.map((route) => ({ route, action: actionOf(route) }))
    const forgotten = known.filter(({ route, action }) => action && SECRET_ACTIONS.includes(action) && !route.secret)
    const unexpected = known.filter(({ route, action }) => route.secret && !(action && SECRET_ACTIONS.includes(action)))
    expect({ forgotten: forgotten.map(({ route }) => label(route)), unexpected: unexpected.map(({ route }) => label(route)) }).toEqual({
      forgotten: [],
      unexpected: [],
    })
  })
})

describe("lecture d'un fichier de routes", () => {
  it("une route sans garde, une garde, un secret et une adresse de Rails se voient", () => {
    const routes = routesFrom("x.routes.ts", (router) => {
      router.get("/api/a", (c) => c.json({}))
      router.get("/api/b", secret(), team(), (c) => c.json({}))
      router.get("/api/c", open(), alsoAtRailsPath(), (c) => c.json({}))
    })
    expect(routes.map(({ path, guard, secret: isSecret, atRailsPath }) => [path, guard?.kind ?? null, isSecret, atRailsPath])).toEqual([
      ["/api/a", null, false, false],
      ["/api/b", "actor", true, false],
      ["/api/c", "open", false, true],
    ])
  })

  it.each<[string, RoutesFile, string]>([
    ["deux gardes", (router) => void router.get("/api/a", open(), team(), (c) => c.json({})), "une seule garde"],
    ["use", (router) => void router.use("/api/*", open()), "interdits"],
    ["hors de /api", (router) => void router.get("/a", open(), (c) => c.json({})), "commencer par /api/"],
  ])("%s : refusé au démarrage", (_title, define, message) => {
    expect(() => routesFrom("x.routes.ts", define)).toThrow(message)
  })

  it("une adresse fixe passe avant un paramètre, quel que soit l'ordre des fichiers", async () => {
    await testApp([
      (router) => void router.get("/api/cours/:slug", open(), (c) => c.json({ slug: c.req.param("slug") })),
      (router) => void router.get("/api/cours/:id{[0-9]+}", open(), (c) => c.json({ id: c.req.param("id") })),
      (router) => void router.get("/api/cours/nouveau", open(), (c) => c.json({ form: true })),
    ])
    expect((await visitor().get("/api/cours/nouveau")).json).toEqual({ form: true })
    expect((await visitor().get("/api/cours/12")).json).toEqual({ id: "12" })
    expect((await visitor().get("/api/cours/racines")).json).toEqual({ slug: "racines" })
  })

  it("un fichier se lit aussi à l'adresse de Rails ; une route ordinaire, non", async () => {
    await testApp((router) => {
      router.get("/api/image", open(), alsoAtRailsPath(), (c) => c.text("image"))
      router.get("/api/autre", open(), (c) => c.text("x"))
    })
    expect((await visitor().get("/image")).text).toBe("image")
    expect((await visitor().get("/autre")).status).toBe(404)
  })

  it("une garde posée hors d'un fichier de routes refuse", async () => {
    const app = new Hono<AppEnv>().get("/x", signedIn(), (c) => c.text("ouvert")).onError((error, c) => c.text(error.message, 500))
    expect((await app.request("/x")).status).toBe(500)
  })
})

describe("table des routes de Rails", () => {
  it.each([
    ["GET", "/", "homepage#index"],
    ["GET", "/login", "identity/sessions#new"],
    ["POST", "/session", "identity/sessions#create"],
    ["GET", "/teams/jobs", null],
    ["GET", "/adresse/inconnue", null],
  ])("%s %s → %s", (method, path, expected) => expect(railsAction(method, path)).toBe(expected))
})
