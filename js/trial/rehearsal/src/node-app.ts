import { type ChildProcess, spawn } from "node:child_process"
import { once } from "node:events"
import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { RehearsalError } from "./lines.ts"
import { pause, waitUp } from "./web.ts"

export type NodeSettings = {
  directory: string
  scratch: string
  port: number
  database: { host: string; port: string; user: string; name: string }
}

/** L'application de l'image, lancée comme la production la lance : le rôle, puis le serveur. Ce qu'elle écrit n'est jamais montré. */
export class NodeApp {
  readonly url: string
  readonly #settings: NodeSettings
  #server: ChildProcess | null = null

  constructor(settings: NodeSettings) {
    this.#settings = settings
    this.url = `http://127.0.0.1:${settings.port}`
  }

  async start(jobs: 0 | 1): Promise<void> {
    const { directory, scratch, port, database } = this.#settings
    const [passwordFile, roleFile] = [join(scratch, "db_password"), join(scratch, "role_password")]
    // PostgreSQL de la copie n'a pas de mot de passe (réseau fermé) ; role.ts en lit un, celui-ci ne sert à rien.
    writeFileSync(passwordFile, "aucun")
    const role = spawn(process.execPath, ["deploy/role.ts"], {
      cwd: directory,
      stdio: "ignore",
      env: {
        PGHOST: database.host,
        PGPORT: database.port,
        PGUSER: database.user,
        PGDATABASE: database.name,
        DB_PASSWORD_FILE: passwordFile,
        ROLE_PASSWORD_FILE: roleFile,
      },
    })
    const [code] = await once(role, "exit")
    if (code !== 0) throw new RehearsalError("droits")
    const password = readFileSync(roleFile, "utf8")
    this.#server = spawn(process.execPath, ["src/server/main.ts"], {
      cwd: directory,
      stdio: "ignore",
      env: {
        ...process.env,
        DATABASE_URL: `postgresql://lnclass_js:${password}@${database.host}:${database.port}/${database.name}`,
        PORT: String(port),
        JOBS_ENABLED: "true",
        JOB_CONCURRENCY: String(jobs),
      },
    })
    await waitUp(this.url, 90, () => this.alive)
  }

  get alive(): boolean {
    return this.#server !== null && this.#server.exitCode === null && this.#server.signalCode === null
  }

  /** SIGTERM, comme Docker, et les 40 s que la production lui laisse. */
  async stop(): Promise<void> {
    const server = this.#server
    this.#server = null
    if (server === null || server.exitCode !== null || server.signalCode !== null) return
    const gone = once(server, "exit")
    server.kill("SIGTERM")
    const late = await Promise.race([gone.then(() => false), pause(40_000).then(() => true)])
    if (!late) return
    server.kill("SIGKILL")
    await gone
    throw new RehearsalError("delai")
  }
}
