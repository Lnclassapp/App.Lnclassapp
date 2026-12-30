import { type ChildProcess, spawn } from "node:child_process"
import { existsSync, mkdirSync, openSync, readFileSync, rmdirSync, statSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import { join } from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { Copy } from "./databases.ts"
import { fillFiles, storageOf } from "./files.ts"
import { send } from "./request.ts"
import { databaseUrl, HERE, REFERENCE, SETTINGS } from "./settings.ts"

export const APP = join(HERE, "../../apps/lnclass")
const SERVER = join(REFERENCE, "server.json")
const LOCK = join(REFERENCE, "server.lock")
const IDLE = "lnclass_cmp_idle"

export const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const server = createServer()
    server.on("error", reject)
    server.listen(0, "127.0.0.1", () => {
      const address = server.address()
      server.close(() => (typeof address === "object" && address ? resolve(address.port) : reject(new Error("aucun port libre"))))
    })
  })

const answers = async (port: number, path: string): Promise<boolean> => {
  try {
    return (await send({ method: "GET", port, path })).status < 500
  } catch (error) {
    if (error instanceof Error && "code" in error) return false
    throw error
  }
}

async function until(ready: () => Promise<boolean>, seconds: number, failure: () => string): Promise<void> {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(250)) if (await ready()) return
  throw new Error(failure())
}

type Server = { pid: number; port: number }
const knownServer = (): Server | null => (existsSync(SERVER) ? (JSON.parse(readFileSync(SERVER, "utf8")) as Server) : null)

/** Un seul Rails de référence pour toutes les exécutions : le premier qui en a besoin le lance, il s'arrête seul après 20 minutes sans requête. */
export async function sharedRails(): Promise<number> {
  for (;;) {
    const known = knownServer()
    if (known && (await answers(known.port, "/__reference/forget"))) return known.port
    if (lock()) break
    await sleep(500)
  }
  try {
    await (await Copy.create(IDLE)).close()
    const port = await freePort()
    const log = join(REFERENCE, "server.log")
    const output = openSync(log, "w")
    const child = spawn("bash", ["-c", `. "${HERE}/rails/env.sh" && cd "$REF/rails" && exec bundle exec puma -C config/puma.rb`], {
      detached: true,
      stdio: ["ignore", output, output],
      env: { ...process.env, PORT: String(port), DATABASE_URL: databaseUrl(IDLE), LNCLASS_REFERENCE_SERVER: "1" },
    })
    child.unref()
    await until(
      () => answers(port, "/__reference/forget"),
      90,
      () => `Rails ne répond pas : ${log}`,
    )
    writeFileSync(SERVER, JSON.stringify({ pid: child.pid, port }))
    return port
  } finally {
    rmdirSync(LOCK)
  }
}

export function stopRails(): string {
  const known = knownServer()
  if (!known) return "aucun Rails lancé"
  try {
    process.kill(known.pid, "SIGTERM")
    return `Rails arrêté (${known.pid})`
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ESRCH") return "Rails déjà arrêté"
    throw error
  }
}

/** Un verrou de plus de deux minutes vient d'une exécution tuée. */
function lock(): boolean {
  try {
    mkdirSync(LOCK)
    return true
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error
    if (existsSync(LOCK) && Date.now() - statSync(LOCK).mtimeMs > 120_000) rmdirSync(LOCK)
    return false
  }
}

// Les services du dehors : jamais ceux du terminal qui lance l'outil, puisque cross-read joue pour de vrai les tâches qui les appellent.
const OUTSIDE = /^(HQ|OPENROUTER|VAPID|PUSH|BUCKET|ANDROID|RAILWAY|PR)_/

/** Les réglages de l'app Node sur cette copie. */
export const nodeEnvironment = (database: string): NodeJS.ProcessEnv => ({
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !OUTSIDE.test(name))),
  ...SETTINGS,
  NODE_ENV: "production",
  TZ: "UTC",
  DATABASE_URL: databaseUrl(database),
  STORAGE_ROOT: storageOf(database),
  // Comme le Rails de référence, sans ouvrier : le serveur met une tâche en file et ne la joue pas ; cross-read/player.ts la joue à part.
  JOBS_ENABLED: "true",
  JOB_CONCURRENCY: "0",
  // LNCLASS_INSTANTS : cross-read.ts seul le pose.
  NODE_OPTIONS: ["lib/frozen-clock.ts", ...(process.env.LNCLASS_INSTANTS ? ["cross-read/record-instants.ts"] : [])]
    .map((file) => `--import=${join(HERE, file)}`)
    .join(" "),
})

/** L'app Node de cette exécution, sur sa copie de la base et des fichiers. LNCLASS_NODE_COMMAND remplace la commande de lancement. */
export async function startNode(database: string): Promise<{ port: number; stop: () => Promise<void> }> {
  const port = await freePort()
  const command = process.env.LNCLASS_NODE_COMMAND ?? "node src/server/main.ts"
  const log = join(REFERENCE, `${database}.log`)
  const output = openSync(log, "w")
  fillFiles(database)
  const child: ChildProcess = spawn("bash", ["-c", `exec ${command}`], {
    cwd: APP,
    detached: true,
    stdio: ["ignore", output, output],
    env: { ...nodeEnvironment(database), PORT: String(port) },
  })
  const stop = async (): Promise<void> => {
    if (child.exitCode !== null || child.signalCode !== null || !child.pid) return
    process.kill(-child.pid, "SIGTERM")
    await Promise.race([new Promise((resolve) => child.once("exit", resolve)), sleep(5000)])
    if (child.exitCode === null && child.signalCode === null) process.kill(-child.pid, "SIGKILL")
  }
  const tail = (): string => readFileSync(log, "utf8").split("\n").slice(-15).join("\n")
  try {
    await until(
      async () => {
        if (child.exitCode !== null) throw new Error(`L'app Node s'est arrêtée (${command}) :\n${tail()}`)
        return answers(port, "/up")
      },
      60,
      () => `L'app Node ne répond pas (${command}) :\n${tail()}`,
    )
  } catch (error) {
    await stop()
    throw error
  }
  return { port, stop }
}
