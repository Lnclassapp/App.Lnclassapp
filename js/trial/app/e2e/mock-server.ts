// Un faux serveur, écrit d'après le contrat : l'app et l'API à la même adresse, avec la même politique de contenu (CSP) que le vrai.
// L'intégration avec la vraie API vient à l'étape suivante ; ici, on commande les pannes.
import { randomUUID } from "node:crypto"
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"
import { gradeCopy } from "@lnclass/grader"
import type { ExercisePack, SentCopy, ServerCopy, SyncResult, TrialReport } from "@lnclass/trial-contract"
import { packDigest } from "../../api/src/infrastructure/pack-digest.ts"
import { type Asset, loadSite } from "../../api/src/infrastructure/site.ts"
import { contentPolicy } from "../../api/src/security-headers.ts"
import { ACCOUNTS, LESSONS } from "../../api/src/seed/content.ts"

type Account = (typeof ACCOUNTS)[number]
type Stored = ServerCopy & { student: string; pack_token: string }

export async function startMock(dir: string) {
  let site = loadSite(dir)
  let policy = contentPolicy(site.inline)
  const sessions = new Map<string, Account>()
  const copies: Stored[] = []
  const reports: TrialReport[] = []
  const requests: string[] = []
  /** Le numéro de version des exercices : en changer simule une correction du professeur. */
  let edition = 1
  let hangs = false

  const lesson = (id: string) => LESSONS.find((one) => one.public_id === id)
  const card = ({ html: _html, exercise, ...rest }: (typeof LESSONS)[number]) => ({ ...rest, exercise_public_id: exercise.public_id })

  function packOf(id: string): ExercisePack | null {
    const found = LESSONS.find((one) => one.exercise.public_id === id)?.exercise
    if (!found) return null
    const questions = edition === 1 ? found.questions : found.questions.map((one) => ({ ...one, points: "3.0" }))
    const { public_id, ...rest } = found
    return {
      ...rest,
      exercise_public_id: public_id,
      questions,
      digest: packDigest(questions),
      pack_token: `e${edition}.${randomUUID()}`,
      issued_at: new Date().toISOString(),
    }
  }

  function receive(student: string, copy: SentCopy): SyncResult {
    const id = { client_copy_id: copy.client_copy_id }
    const known = copies.find((one) => one.client_copy_id === copy.client_copy_id)
    if (known)
      return known.student === student
        ? { ...id, status: "already_synced", percent: known.percent }
        : { ...id, status: "rejected", reason: "wrong_owner" }
    const pack = packOf(copy.exercise_public_id)
    if (!pack || !copy.pack_token.startsWith(`e${edition}.`)) return { ...id, status: "rejected", reason: "stale" }
    const { percent } = gradeCopy(pack.questions, copy.answers)
    const { exercise_public_id, submitted_at, pack_token } = copy
    copies.push({ ...id, exercise_public_id, submitted_at, percent, received_at: new Date().toISOString(), student, pack_token })
    return { ...id, status: "synced", percent }
  }

  function api(method: string, path: string, token: string, body: unknown): { status: number; body?: unknown; cookie?: string } {
    if (method === "POST" && path === "/session") {
      const { contact, pin } = body as { contact: string; pin: string }
      const account = ACCOUNTS.find((one) => one.contact === contact && one.pin === pin)
      if (!account) return { status: 401, body: { error: "invalid" } }
      const next = randomUUID()
      sessions.delete(token)
      sessions.set(next, account)
      return { status: 200, body: { student: { public_id: account.public_id, first_name: account.first_name } }, cookie: next }
    }
    if (method === "DELETE" && path === "/session") {
      sessions.delete(token)
      return { status: 204, cookie: "" }
    }

    const account = sessions.get(token)
    if (!account) return { status: 401, body: { error: "unauthorized" } }
    const { public_id, first_name } = account
    if (path === "/home") return { status: 200, body: { student: { public_id, first_name }, lessons: LESSONS.map(card) } }
    if (path === "/copies") return { status: 200, body: { copies: copies.filter((copy) => copy.student === public_id) } }
    if (path === "/reports") {
      reports.push(body as TrialReport)
      return { status: 204 }
    }
    if (path === "/offline_copies") {
      const sent = body as { student_public_id: string; copies: SentCopy[] }
      if (sent.student_public_id !== public_id) return { status: 409, body: { error: "account_changed" } }
      return { status: 200, body: { results: sent.copies.map((copy) => receive(public_id, copy)) } }
    }
    const [, kind, id = "", tail] = path.split("/")
    const found = kind === "lessons" ? lesson(id) : undefined
    if (found) return { status: 200, body: { ...card(found), html: found.html } }
    const pack = kind === "exercises" && tail === "pack" ? packOf(id) : null
    return pack ? { status: 200, body: pack } : { status: 404, body: { error: "not_found" } }
  }

  async function answer(request: IncomingMessage, response: ServerResponse) {
    const { pathname } = new URL(request.url ?? "/", "http://localhost")
    requests.push(`${request.method} ${pathname}`)
    if (hangs) return
    response.setHeader("Content-Security-Policy", policy)
    if (!pathname.startsWith("/api/v1/")) return serve(response, pathname)
    response.setHeader("Cache-Control", "no-store")
    const method = request.method ?? "GET"
    const own = `http://${request.headers.host}`
    if (method !== "GET" && request.headers.origin !== own) return void response.writeHead(403).end('{"error":"cross_site"}')
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk)
    const body: unknown = chunks.length > 0 ? JSON.parse(Buffer.concat(chunks).toString()) : null
    const token = /trial=([\w-]+)/.exec(request.headers.cookie ?? "")?.[1] ?? ""
    const reply = api(method, pathname.slice("/api/v1".length), token, body)
    if (reply.cookie !== undefined)
      response.setHeader("Set-Cookie", `trial=${reply.cookie}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${reply.cookie ? 86400 : 0}`)
    response
      .writeHead(reply.status, { "Content-Type": "application/json" })
      .end(reply.body === undefined ? undefined : JSON.stringify(reply.body))
  }

  function serve(response: ServerResponse, path: string) {
    const isScreen = !path.startsWith("/assets/") && !path.slice(path.lastIndexOf("/")).includes(".")
    const asset: Asset | undefined = site.assets.get(path) ?? (isScreen ? site.assets.get("/index.html") : undefined)
    if (!asset) return void response.writeHead(404).end()
    const headers: Record<string, string> = {
      "Content-Type": asset.type,
      "Cache-Control": asset.immutable ? "public, max-age=31536000, immutable" : "no-cache",
    }
    if (asset.packed.gzip) headers["Content-Encoding"] = "gzip"
    response.writeHead(200, headers).end(asset.packed.gzip ?? asset.plain)
  }

  let server: Server
  const listen = (port: number) =>
    new Promise<number>((resolve) => {
      server = createServer((request, response) => {
        answer(request, response).catch((error: unknown) => {
          console.error("faux serveur", error)
          response.destroy()
        })
      })
      server.listen(port, "127.0.0.1", () => resolve((server.address() as AddressInfo).port))
    })
  const port = await listen(0)
  const down = () =>
    new Promise<void>((resolve) => {
      server.close(() => resolve())
      server.closeAllConnections()
    })

  return {
    url: `http://localhost:${port}`,
    copies,
    reports,
    requests,
    sessions,
    /** Plus de réseau : la porte est vraiment fermée, pour la page comme pour le service worker. */
    down,
    up: () => listen(port),
    deploy(next: string) {
      site = loadSite(next)
      policy = contentPolicy(site.inline)
    },
    editExercises: () => {
      edition += 1
    },
    /** Répond à rien : un réseau qui prend les requêtes et ne rend rien. */
    hang: (on: boolean) => {
      hangs = on
    },
  }
}

export type Mock = Awaited<ReturnType<typeof startMock>>
