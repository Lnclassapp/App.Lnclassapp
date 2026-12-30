import { DEFAULT_DATABASE_URL } from "./infrastructure/database.ts"
import { accountsFrom } from "./seed/accounts.ts"
import { resetDatabase } from "./seed/reset-database.ts"

const ifEmpty = process.argv.includes("--if-empty")
const { name, state } = await resetDatabase(process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL, accountsFrom(process.env), { ifEmpty })
console.log(
  state === "created" ? `Base ${name} prête : schéma et données fictives.` : `Base ${name} déjà remplie : copies et mesures gardées.`,
)
