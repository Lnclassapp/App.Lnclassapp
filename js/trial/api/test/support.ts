import { randomBytes, randomUUID } from "node:crypto"
import { serve } from "@hono/node-server"
import type { ExercisePack, SentCopy, SyncResult, TrialReport } from "@lnclass/trial-contract"
import { TRIAL_ACCOUNT } from "@lnclass/trial-contract"
import pg from "pg"
import { type AppOptions, createApp } from "../src/app.ts"
import { connect, type Db, DEFAULT_DATABASE_URL } from "../src/infrastructure/database.ts"
import { ACCOUNTS } from "../src/seed/content.ts"
import { resetDatabase } from "../src/seed/reset-database.ts"

export const SECRET = "secret-de-test-sans-valeur-0123456789"
export const EXERCISE = "exercice-vecteurs"
export const ORIGIN = "https://essai.test"
export const PUBLIC_SEED = { accounts: ACCOUNTS, chosen: false }

export function scratchUrl(): string {
  const url = new URL(process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL)
  url.pathname = `/api_test_${randomBytes(6).toString("hex")}`
  return url.href
}

export async function dropDatabase(url: string): Promise<void> {
  const admin = new pg.Client({ connectionString: Object.assign(new URL(url), { pathname: "/postgres" }).href })
  await admin.connect()
  await admin.query(`DROP DATABASE IF EXISTS ${new URL(url).pathname.slice(1)} WITH (FORCE)`)
  await admin.end()
}

/** Une base neuve par fichier de test, sur le serveur de DATABASE_URL. */
export async function scratchDatabase(): Promise<{ db: Db; url: string; drop: () => Promise<void> }> {
  const url = scratchUrl()
  await resetDatabase(url, PUBLIC_SEED)
  let dropping = false
  const db = connect(url, (error) => {
    if (!dropping) throw error
  })
  const drop = async () => {
    dropping = true
    await db.destroy()
    await dropDatabase(url)
  }
  return { db, url, drop }
}

/** L'app en HTTPS comme en ligne, une horloge qu'on avance à la main et le journal gardé en mémoire. session : le cookie. */
export function trialApp(db: Db, options: Partial<AppOptions> = {}) {
  const time = { now: new Date("2027-01-10T08:00:00.000Z") }
  const logs: Record<string, unknown>[] = []
  const app = createApp({
    db,
    secret: SECRET,
    clock: () => time.now,
    log: (entry) => logs.push(entry),
    sendsPerMinute: 10_000,
    ...options,
  })
  const request = async (path: string, init: RequestInit = {}, session?: string): Promise<Response> => {
    const headers = new Headers(init.headers)
    if (session) headers.set("Cookie", session)
    return app.request(`${ORIGIN}${path}`, { ...init, headers })
  }
  const api = (path: string, init: RequestInit = {}, session?: string) => request(`/api/v1${path}`, init, session)
  const write = (method: string, path: string, body: unknown, session?: string, headers: Record<string, string> = { Origin: ORIGIN }) =>
    api(path, { method, headers, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) }, session)
  const post = (path: string, body: unknown, session?: string, headers?: Record<string, string>) =>
    write("POST", path, body, session, headers)
  return {
    app,
    time,
    logs,
    request,
    api,
    write,
    post,
    advance: (ms: number) => {
      time.now = new Date(time.now.getTime() + ms)
    },
    signIn: async (account: { contact: string; pin: string } = TRIAL_ACCOUNT, session?: string): Promise<string> => {
      const reply = await post("/session", { contact: account.contact, pin: account.pin }, session)
      if (reply.status !== 200) throw new Error(`connexion refusée : ${reply.status}`)
      return cookieOf(reply)
    },
    pack: async (session: string, exercise = EXERCISE): Promise<ExercisePack> => {
      const reply = await api(`/exercises/${exercise}/pack`, {}, session)
      if (reply.status !== 200) throw new Error(`paquet refusé : ${reply.status}`)
      return (await reply.json()) as ExercisePack
    },
    send: async (session: string, copies: unknown[], student_public_id = "eleve-1"): Promise<SyncResult[]> => {
      const reply = await post("/offline_copies", { student_public_id, copies }, session)
      if (reply.status !== 200) throw new Error(`envoi refusé : ${reply.status}`)
      return ((await reply.json()) as { results: SyncResult[] }).results
    },
  }
}
export type TrialApp = ReturnType<typeof trialApp>

export const cookieOf = (reply: Response): string => reply.headers.get("set-cookie")?.split(";")[0] ?? ""

export const copyOf = (pack: ExercisePack, changes: Partial<SentCopy> = {}): SentCopy => ({
  client_copy_id: randomUUID(),
  exercise_public_id: pack.exercise_public_id,
  pack_token: pack.pack_token,
  started_at: pack.issued_at,
  submitted_at: pack.issued_at,
  answers: perfectAnswers(pack),
  ...changes,
})

/** Les réponses d'un élève qui a tout juste, dans la forme que le téléphone envoie. */
export function perfectAnswers({ questions }: Pick<ExercisePack, "questions">): SentCopy["answers"] {
  const entries = questions.map(({ id, kind, answers, display }) => {
    const shown = (rank: number) => String(display.indexOf(rank))
    const right = answers.map((_, rank) => rank).filter((rank) => answers[rank]?.correct)
    const blanks = (value: (rank: number) => string) => Object.fromEntries(right.map((rank) => [String(answers[rank]?.blank), value(rank)]))
    const isMulti = answers.some((answer) => answer.blank > 0)
    if (kind === "written") return [id, { response_text: "Ma rédaction." }]
    if (kind === "ordering" || kind === "matching") return [id, { display_order: answers.map((_, rank) => shown(rank)) }]
    if (kind === "choice") return [id, { display_order: right.map(shown) }]
    if (kind === "select") return [id, isMulti ? { blanks: blanks(shown) } : { display_order: right.map(shown) }]
    return [id, isMulti ? { blanks: blanks((rank) => answers[rank]?.content ?? "") } : { response_text: answers[0]?.content ?? "" }]
  })
  return Object.fromEntries(entries)
}

export const reportOf = (changes: Partial<TrialReport> = {}): TrialReport => ({
  device_id: "telephone-a",
  taken_at: "2027-01-10T07:59:00.000Z",
  device: { user_agent: "Mozilla/5.0 (Linux; Android 13)", memory_gb: 2, cores: 8, screen: "360x800@2", standalone: true },
  launches: Array.from({ length: 10 }, (_, index) => ({
    ms: 1000 + index * 100,
    offline: index % 2 === 0,
    from_worker: true,
    at: "2027-01-10T07:50:00Z",
  })),
  frames: [
    { gesture: "scroll", frames: 200, under_33ms: 190, worst_ms: 80 },
    { gesture: "drag", frames: 100, under_33ms: 89, worst_ms: 120 },
  ],
  copies: { kept: 30, on_server: 30, lost: [], duplicated: [], waiting: 0 },
  ...changes,
})

/** Un vrai serveur HTTP, sur un port libre : seul moyen de voir une coupure de réseau. */
export async function listen(app: TrialApp["app"]): Promise<{ url: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server = serve({ fetch: app.fetch, port: 0, hostname: "127.0.0.1" }, ({ port }) => {
      resolve({ url: `http://127.0.0.1:${port}`, close: () => new Promise((done) => server.close(() => done())) })
    })
  })
}
