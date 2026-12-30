import { createHmac, randomBytes } from "node:crypto"
import { db, transaction } from "@lnclass/db"
import { create, useTestDatabase as openTestDatabase } from "@lnclass/db/testing"
import { cookieJar } from "@lnclass/rails-compat"
import { afterAll, beforeAll, expect } from "vitest"
import { createApp } from "#server/app.ts"
import { config, keys, secretDigestKey } from "#server/config.ts"
import type { Role, Router, RoutesFile } from "#server/http/env.ts"
import type { Pages } from "#server/http/pages.ts"
import { REQUEST_HEADER } from "#server/http/protection.ts"

type NewRow<T extends Parameters<typeof create>[0]> = Awaited<ReturnType<typeof create<T>>>
export type UserRow = NewRow<"users">
type Overrides<T extends Parameters<typeof create>[0]> = Parameters<typeof create<T>>[1]

const ORIGIN = "http://localhost"
let app: Promise<Router> | null = null

/** Une base neuve pour le fichier de test ; chaque test s'enveloppe ensuite dans inRollback(…). */
export function withDatabase(): void {
  let drop: (() => Promise<void>) | null = null
  beforeAll(async () => {
    drop = (await openTestDatabase()).drop
  })
  afterAll(() => drop?.())
}

/** Sert les routes données (sans elles, toutes) aux clients créés ensuite. Donner les siennes garde le test indépendant des autres fichiers. */
export function testApp(routes?: RoutesFile | readonly RoutesFile[], { pages = null }: { pages?: Pages | null } = {}): Promise<Router> {
  const given =
    routes && Object.fromEntries((Array.isArray(routes) ? routes : [routes]).map((file: RoutesFile, index) => [`test-${index}`, file]))
  app = createApp({ ...(given && { routes: given }), pages })
  return app
}

export type Reply<T> = { readonly status: number; readonly json: T; readonly text: string; readonly headers: Headers }
type Options = { headers?: Record<string, string> }
type Payload = object | FormData | string

/** Un navigateur : garde ses cookies, envoie Origin et notre en-tête comme le fait l'écran. */
export class Client {
  /** Les cookies tels qu'ils voyagent (signés, encodés) ; cookies.delete(nom) les oublie. */
  readonly cookies = new Map<string, string>()

  get = <T = unknown>(path: string, options?: Options): Promise<Reply<T>> => this.#send<T>("GET", path, undefined, options)
  post = <T = unknown>(path: string, body?: Payload, options?: Options): Promise<Reply<T>> => this.#send<T>("POST", path, body, options)
  patch = <T = unknown>(path: string, body?: Payload, options?: Options): Promise<Reply<T>> => this.#send<T>("PATCH", path, body, options)
  put = <T = unknown>(path: string, body?: Payload, options?: Options): Promise<Reply<T>> => this.#send<T>("PUT", path, body, options)
  delete = <T = unknown>(path: string, body?: Payload, options?: Options): Promise<Reply<T>> => this.#send<T>("DELETE", path, body, options)

  /** Pose un cookie signé, comme le serveur l'aurait fait. */
  sign(name: string, value: Parameters<ReturnType<typeof cookieJar>["writeSigned"]>[1]): void {
    this.cookies.set(name, cookieJar(keys()).writeSigned(name, value, undefined))
  }

  async #send<T>(method: string, path: string, body: Payload | undefined, { headers = {} }: Options = {}): Promise<Reply<T>> {
    const sent = new Headers(method === "GET" ? {} : { Origin: ORIGIN, [REQUEST_HEADER]: "1" })
    if (this.cookies.size > 0) sent.set("Cookie", [...this.cookies].map(([name, raw]) => `${name}=${raw}`).join("; "))
    const isRaw = body === undefined || body instanceof FormData || typeof body === "string"
    if (body !== undefined && !(body instanceof FormData)) sent.set("Content-Type", "application/json")
    for (const [name, value] of Object.entries(headers)) sent.set(name, value)
    app ??= createApp()
    const init: RequestInit = { method, headers: sent, ...(body !== undefined && { body: isRaw ? body : JSON.stringify(body) }) }
    const response = await (await app).request(`${ORIGIN}${path}`, init)
    for (const cookie of response.headers.getSetCookie()) this.#keep(cookie)
    const text = await response.text()
    const isJson = response.headers.get("Content-Type")?.includes("json") ?? false
    return { status: response.status, json: (isJson ? JSON.parse(text) : null) as T, text, headers: response.headers }
  }

  #keep(cookie: string): void {
    const pair = cookie.split(";", 1)[0] ?? ""
    const name = pair.slice(0, pair.indexOf("="))
    const expires = cookie.match(/expires=([^;]+)/i)?.[1]
    if (expires && Date.parse(expires) <= Date.now()) this.cookies.delete(name)
    else this.cookies.set(name, pair.slice(name.length + 1))
  }
}

/** Un formulaire avec fichiers : upload({ titre: "…" }, { photo: { bytes, name: "p.jpg", type: "image/jpeg" } }). */
export function upload(
  fields: Record<string, string>,
  files: Record<string, { bytes: Uint8Array | string; name: string; type: string }> = {},
): FormData {
  const form = new FormData()
  for (const [name, value] of Object.entries(fields)) form.append(name, value)
  for (const [field, { bytes, name, type }] of Object.entries(files)) form.append(field, new File([bytes as string], name, { type }))
  return form
}

export const visitor = (): Client => new Client()

type SignInOptions = {
  /** L'établissement de rattachement ; absent, un nouveau pour l'enseignant et la direction ; null, aucun (compte en attente). */
  schoolId?: number | null
  /** Fonction d'une direction ; chef d'établissement par défaut. */
  position?: "head" | "deputy" | "educator" | "secretary"
  /** false : un compte de l'équipe qui n'a pas encore donné son second facteur. */
  isVerified?: boolean
}
export type SignedInClient = Client & { readonly user: UserRow; readonly schoolId: number | null }

/** Un compte neuf de ce rôle, déjà connecté : signInAs("teacher", { first_name: "Awa" }). */
export async function signInAs(role: Role, overrides: Overrides<"users"> = {}, options: SignInOptions = {}): Promise<SignedInClient> {
  const user = await create("users", { role, ...overrides })
  const needsSchool = role === "teacher" || role === "school_admin"
  const schoolId = options.schoolId === undefined && needsSchool ? (await create("schools")).id : (options.schoolId ?? null)
  if (role === "teacher") {
    await create("teacher_profiles", { user_id: user.id, onboarding_completed_at: new Date() })
    if (schoolId !== null) await create("teacher_schools", { teacher_id: user.id, school_id: schoolId, primary: true })
  }
  if (role === "school_admin" && schoolId !== null)
    await create("school_staffs", { user_id: user.id, school_id: schoolId, position: options.position ?? "head" })
  return Object.assign(await clientFor(user, options), { user, schoolId })
}

/** Ouvre une session pour un compte qui existe déjà. */
export async function clientFor(
  user: Pick<UserRow, "id" | "role">,
  { isVerified = true }: Pick<SignInOptions, "isVerified"> = {},
): Promise<Client> {
  const token = randomBytes(24).toString("hex")
  const now = new Date()
  await create("sessions", {
    user_id: user.id,
    token_digest: createHmac("sha256", secretDigestKey()).update(token).digest("hex"),
    created_at: now,
    last_seen_at: now,
    second_factor_verified_at: user.role === "team" && isVerified ? now : null,
  })
  const client = new Client()
  client.sign("session_token", token)
  return client
}

const ROLES = { visitor: null, student: "student", teacher: "teacher", school_admin: "school_admin", team: "team" } as const
class Undo extends Error {}

/**
 * Le tableau des droits d'une route : expectRights("GET /api/teams", { visitor: 401, student: 403, teacher: 403, team: 200 }).
 * Chaque rôle a son compte neuf ; ce que sa requête écrit est annulé avant le rôle suivant.
 */
export async function expectRights(
  route: `${"GET" | "POST" | "PATCH" | "PUT" | "DELETE"} /${string}`,
  expected: Partial<Record<keyof typeof ROLES, number>>,
  { body, options }: { body?: Payload; options?: SignInOptions } = {},
): Promise<void> {
  const [method = "GET", path = "/"] = route.split(" ", 2)
  const verb = method.toLowerCase() as "get" | "post" | "patch" | "put" | "delete"
  const actual: Partial<Record<string, number>> = {}
  for (const who of Object.keys(expected) as (keyof typeof ROLES)[]) {
    const role = ROLES[who]
    const attempt = async () => {
      const client = role ? await signInAs(role, {}, options) : visitor()
      actual[who] = (verb === "get" ? await client.get(path) : await client[verb](path, body)).status
      throw new Undo()
    }
    await transaction(attempt, { requiresNew: true }).catch((error: unknown) => {
      if (!(error instanceof Undo)) throw error
    })
  }
  expect(actual, route).toEqual(expected)
}

/** Les faits d'usage écrits, dans l'ordre. */
export const events = (name: string) => db().selectFrom("analytics_events").selectAll().where("name", "=", name).orderBy("id").execute()

export { config }
