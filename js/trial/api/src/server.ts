import { serve } from "@hono/node-server"
import { createApp } from "./app.ts"
import { readConfig } from "./config.ts"
import { usesPublicPin } from "./infrastructure/accounts.ts"
import { connect } from "./infrastructure/database.ts"
import { describeError, logToConsole as log } from "./log.ts"
import { ACCOUNTS } from "./seed/content.ts"

const { production, port, databaseUrl, options } = readConfig(process.env)
const db = connect(databaseUrl, (error) => log({ event: "idle_connection_lost", ...describeError(error) }))
const publicPins = ACCOUNTS.map((account) => account.pin)
// On juge la base et non le réglage : une base semée en local puis mise en ligne garderait les codes du dépôt.
if (production && (await usesPublicPin(db, publicPins)))
  throw new Error("Refusé : un élève a encore un code public du dépôt. Donne TRIAL_PINS, puis lance reset.ts --if-empty.")

const app = createApp({ db, log, ...options })
const server = serve({ fetch: app.fetch, port }, (info) => log({ event: "listening", port: info.port, tools: options.tools }))

function stop() {
  server.close(async () => {
    await db.destroy()
    process.exit(0)
  })
  // Une connexion gardée ouverte par un téléphone ne retient pas l'arrêt.
  setTimeout(() => process.exit(0), 5000).unref()
}
process.once("SIGTERM", stop)
process.once("SIGINT", stop)
