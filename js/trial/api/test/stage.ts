// Le vrai serveur de l'essai pour les parcours dans Chromium : la vraie API, une vraie base, et des pannes à la demande.
import type { AddressInfo } from "node:net"
import { type ServerType, serve } from "@hono/node-server"
import { sql } from "kysely"
import { createApp } from "../src/app.ts"
import { SECRET, scratchDatabase } from "./support.ts"

export type StoredCopy = { client_copy_id: string; student_public_id: string; percent: number }
export type Cut = "none" | "before" | "after"

/** dir : l'app construite. Comme en ligne, politique de contenu comprise ; seul le cookie change, faute de https sur localhost. */
export async function startStage(dir: string) {
  const { db, drop } = await scratchDatabase()
  const requests: string[] = []
  const problems: Record<string, unknown>[] = []
  let hangs = false

  const build = (staticDir: string) =>
    createApp({
      db,
      staticDir,
      secret: SECRET,
      insecure: true,
      tools: true,
      sendsPerMinute: 10_000,
      log: (entry) => void (/error/.test(String(entry.event)) && problems.push(entry)),
    })
  let app = build(dir)

  let server: ServerType
  const listen = (port: number) =>
    new Promise<number>((resolve) => {
      const fetch: typeof app.fetch = (request, ...rest) => {
        requests.push(`${request.method} ${new URL(request.url).pathname}`)
        return hangs ? new Promise<Response>(() => undefined) : app.fetch(request, ...rest)
      }
      server = serve({ fetch, port, hostname: "127.0.0.1" }, (info: AddressInfo) => resolve(info.port))
    })
  const port = await listen(0)
  const down = () =>
    new Promise<void>((resolve) => {
      server.close(() => resolve())
      if ("closeAllConnections" in server) server.closeAllConnections()
    })

  return {
    url: `http://localhost:${port}`,
    /** « POST /api/v1/… », dans l'ordre d'arrivée. */
    requests,
    /** Les erreurs du serveur : aucune n'est attendue dans un parcours. */
    problems,
    copies: async (): Promise<StoredCopy[]> =>
      db.selectFrom("copies").select(["client_copy_id", "student_public_id", "percent"]).orderBy("client_copy_id").execute(),
    reports: async () => (await db.selectFrom("reports").select("report").orderBy("id").execute()).map((row) => row.report),
    endSessions: async (): Promise<void> => void (await db.deleteFrom("sessions").execute()),
    /** Une vraie perte, pour vérifier qu'elle se voit. */
    loseACopy: async (): Promise<void> => {
      await sql`DELETE FROM copies WHERE client_copy_id = (SELECT client_copy_id FROM copies LIMIT 1)`.execute(db)
    },
    /** Plus de réseau : la porte est vraiment fermée, pour la page comme pour le service worker. */
    down,
    up: async (): Promise<void> => void (await listen(port)),
    /** Coupe les prochains envois : before, rien n'est lu ; after, tout est écrit mais le téléphone ne le sait pas. */
    async cut(mode: Cut, times = 1): Promise<void> {
      const reply = await app.request("/trial/fault", {
        method: "POST",
        body: JSON.stringify({ mode, times: mode === "none" ? null : times }),
      })
      if (reply.status !== 200) throw new Error(`panne refusée : ${reply.status}`)
    },
    /** Prend les requêtes et ne répond à rien. */
    hang(on: boolean): void {
      hangs = on
    },
    deploy(next: string): void {
      app = build(next)
    },
    async throwAway(): Promise<void> {
      if (server.listening) await down()
      await drop()
    },
  }
}

export type Stage = Awaited<ReturnType<typeof startStage>>
