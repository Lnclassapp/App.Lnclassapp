import { type ChildProcess, spawn } from "node:child_process"
import { once } from "node:events"
import { Agent, type RequestOptions, request } from "node:http"
import { join } from "node:path"
import { db, sql, transaction } from "@lnclass/db"
import { create, useTestDatabase } from "@lnclass/db/testing"
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { config } from "#server/config.ts"
import { REQUEST_HEADER } from "#server/http/protection.ts"
import { type SignedInClient, signInAs } from "../support/index.ts"

// Le vrai processus : seul lui montre qu'une panne ne l'arrête pas, et comment il s'arrête.
const APP = join(import.meta.dirname, "../..")
let base: Awaited<ReturnType<typeof useTestDatabase>>
beforeAll(async () => {
  base = await useTestDatabase()
})
afterAll(() => base?.drop())

type Line = { event: string; level: string; port?: number; [key: string]: unknown }
type Server = { process: ChildProcess; url: string; lines: Line[]; seen: (event: string) => Promise<Line>; exited: Promise<number | null> }

let running: ChildProcess | null = null
afterEach(() => void running?.kill("SIGKILL"))

async function start(node: readonly string[] = [], env: Record<string, string> = {}): Promise<Server> {
  const { secretKeyBase, encryption } = config()
  const child = spawn(process.execPath, [...node, "src/server/main.ts"], {
    cwd: APP,
    stdio: ["ignore", "pipe", "ignore"],
    env: {
      PATH: process.env.PATH,
      NODE_ENV: "development",
      PORT: "0",
      DATABASE_URL: base.url,
      SECRET_KEY_BASE: secretKeyBase,
      ACTIVE_RECORD_ENCRYPTION_PRIMARY_KEY: encryption.primaryKey,
      ACTIVE_RECORD_ENCRYPTION_DETERMINISTIC_KEY: encryption.deterministicKey,
      ACTIVE_RECORD_ENCRYPTION_KEY_DERIVATION_SALT: encryption.keyDerivationSalt,
      ...env,
    },
  })
  running = child
  const exited = once(child, "exit").then(([code]) => code as number | null)
  const lines: Line[] = []
  let rest = ""
  child.stdout.setEncoding("utf8").on("data", (text: string) => {
    const parts = (rest + text).split("\n")
    rest = parts.pop() ?? ""
    for (const part of parts) if (part.startsWith("{")) lines.push(JSON.parse(part) as Line)
  })
  const seen = (event: string) =>
    vi.waitFor(
      () => {
        const line = lines.find((entry) => entry.event === event)
        if (!line) throw new Error(`« ${event} » absent du journal`)
        return line
      },
      { timeout: 25_000, interval: 50 },
    )
  const { port } = await seen("started")
  return { process: child, url: `http://localhost:${port}`, lines, seen, exited }
}

/** L'enseignant demande un code pour son élève : une route qui écrit dans une transaction. */
async function classroom() {
  const teacher = await signInAs("teacher")
  const room = await create("classrooms", { school_id: teacher.schoolId ?? 0 })
  await create("teacher_classrooms", { teacher_id: teacher.user.id, classroom_id: room.id })
  const student = await create("users")
  await create("classroom_students", { student_id: student.id, classroom_id: room.id, primary: true })
  return { teacher, student }
}
const askCode = (url: string, teacher: SignedInClient, student: { public_id: string }) =>
  fetch(`${url}/api/accounts/${student.public_id}/pin-recovery-codes`, {
    method: "POST",
    headers: { Origin: url, [REQUEST_HEADER]: "1", Cookie: [...teacher.cookies].map((pair) => pair.join("=")).join("; ") },
  })

/** Tient le compte de l'élève, envoie la demande, attend qu'elle s'y arrête, joue le bloc, puis libère. Rend la réponse. */
async function whileBlocked(student: { id: number }, ask: () => Promise<Response>, block: (pid: number) => Promise<void>) {
  const { reply } = await transaction(async () => {
    await db().selectFrom("users").select("id").where("id", "=", student.id).forUpdate().execute()
    const reply = ask()
    reply.catch(() => {}) // lue après la transaction
    const pid = await vi.waitFor(
      async () => {
        const { rows } = await sql<{ pid: number }>`
          SELECT pid FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY (pg_blocking_pids(pid))`.execute(db())
        if (!rows[0]) throw new Error("aucune requête en attente")
        return rows[0].pid
      },
      { timeout: 15_000 },
    )
    await block(pid)
    return { reply }
  })
  return reply
}

/** Deux connexions que l'autre bout garde, comme Caddy : la première attend sans rien demander, la seconde a servi à la demande. */
const kept = new Agent({ keepAlive: true, keepAliveMsecs: 60_000 })
afterAll(() => kept.destroy())
const keptRequest = (url: string, options: RequestOptions = {}): Promise<Response> =>
  new Promise((resolve, reject) => {
    const sent = request(url, { ...options, agent: kept }, (reply) => {
      reply.resume().once("end", () => resolve(new Response(null, { status: reply.statusCode ?? 0 })))
    })
    sent.once("error", reject).end()
  })

describe("le serveur", () => {
  it("connexion coupée par la base pendant une transaction : 500, le processus vit, la demande suivante passe", async () => {
    const { teacher, student } = await classroom()
    const server = await start()
    const ask = () => askCode(server.url, teacher, student)
    const cut = await whileBlocked(student, ask, async (pid) => {
      await sql`SELECT pg_terminate_backend(${pid})`.execute(db())
    })
    expect(cut.status).toBe(500)
    expect(await server.seen("database_connection_lost")).toMatchObject({ level: "error" })
    expect((await ask()).status).toBe(200)

    // La même panne sur une connexion au repos : celle que la demande vient de rendre.
    const { rows } = await sql`SELECT pg_terminate_backend(pid) FROM pg_stat_activity
      WHERE datname = current_database() AND pid <> pg_backend_pid() AND state = 'idle'`.execute(db())
    expect(rows).not.toEqual([])
    await vi.waitFor(() =>
      expect(server.lines).toContainEqual(
        expect.objectContaining({ event: "database_connection_lost", error: "database", sqlstate: "57P01" }),
      ),
    )
    expect((await fetch(`${server.url}/up`)).status).toBe(200)
    expect((await ask()).status).toBe(200)

    server.process.kill("SIGTERM")
    expect(await server.exited).toBe(0)
  }, 60_000)

  it("erreur que personne n'attrape : elle est écrite au journal, puis le serveur s'arrête proprement, en échec", async () => {
    for (const [event, code] of [
      ["uncaught_exception", "throw new Error('panne')"],
      ["unhandled_rejection", "Promise.reject(new Error('panne'))"],
    ] as const) {
      const server = await start(["--import", `data:text/javascript,process.on("SIGUSR2",()=>{${encodeURIComponent(code)}})`])
      server.process.kill("SIGUSR2")
      expect(await server.exited).toBe(1)
      expect(await server.seen(event)).toMatchObject({ level: "error", message: "panne" })
      expect(server.lines.map((line) => line.event)).toContain("stopping")
    }
  }, 60_000)

  it("arrêt demandé : la requête en cours finit, avec les tâches ouvertes, puis le processus rend 0", async () => {
    const { teacher, student } = await classroom()
    const server = await start([], { JOBS_ENABLED: "true" })
    const reply = await whileBlocked(
      student,
      () => askCode(server.url, teacher, student),
      async () => {
        server.process.kill("SIGTERM")
        await server.seen("stopping")
        await new Promise((resolve) => setTimeout(resolve, 500))
      },
    )
    expect(reply.status).toBe(200)
    expect(await server.exited).toBe(0)
    expect(server.lines.filter(({ level }) => level === "error")).toEqual([])
  }, 60_000)

  it("arrêt demandé, connexions gardées par Caddy : ni l'inactive ni celle de la requête en cours ne retiennent l'arrêt", async () => {
    const { teacher, student } = await classroom()
    const server = await start()
    const headers = {
      Origin: server.url,
      [REQUEST_HEADER]: "1",
      Cookie: [...teacher.cookies].map((pair) => pair.join("=")).join("; "),
    }
    const path = `${server.url}/api/accounts/${student.public_id}/pin-recovery-codes`
    const reply = await whileBlocked(
      student,
      () => keptRequest(path, { method: "POST", headers }),
      async () => {
        expect((await keptRequest(`${server.url}/up`)).status).toBe(200)
        server.process.kill("SIGTERM")
        await server.seen("stopping")
      },
    )
    expect(reply.status).toBe(200)
    const answered = Date.now()
    expect(await server.exited).toBe(0)
    expect(Date.now() - answered).toBeLessThan(3000)
  }, 60_000)
})
