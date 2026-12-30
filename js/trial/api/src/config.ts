import { TRIAL_API_PORT } from "@lnclass/trial-contract"
import { z } from "zod"
import { SENDS_PER_MINUTE } from "./app.ts"
import { DEFAULT_DATABASE_URL } from "./infrastructure/database.ts"

const flag = z
  .enum(["0", "1"], { error: "0 ou 1" })
  .default("0")
  .transform((value) => value === "1")
const port = z.coerce.number({ error: "nombre attendu" }).int().min(0).max(65535)

const Settings = z
  .object({
    NODE_ENV: z.string().default(""),
    PORT: port.optional(),
    TRIAL_API_PORT: port.default(TRIAL_API_PORT),
    DATABASE_URL: z.string().default(DEFAULT_DATABASE_URL),
    STATIC_DIR: z.string().min(1).optional(),
    TRIAL_SECRET: z.string({ error: "à fournir" }).min(32, "32 caractères au moins"),
    TRIAL_INSECURE: flag,
    TRIAL_TOOLS: flag,
    TRUST_PROXY: flag,
  })
  .superRefine((settings, context) => {
    if (settings.NODE_ENV !== "production") return
    for (const name of ["TRIAL_INSECURE", "TRIAL_TOOLS"] as const) {
      if (settings[name]) context.addIssue({ code: "custom", path: [name], message: "interdit en production" })
    }
  })

export function readConfig(env: Record<string, string | undefined>) {
  const read = Settings.safeParse(env)
  // Le nom du réglage et la règle, jamais sa valeur.
  if (!read.success) throw new Error(read.error.issues.map((issue) => `${issue.path.join(".")} : ${issue.message}`).join(" ; "))
  const settings = read.data
  return {
    production: settings.NODE_ENV === "production",
    port: settings.PORT ?? settings.TRIAL_API_PORT,
    databaseUrl: settings.DATABASE_URL,
    options: {
      secret: settings.TRIAL_SECRET,
      staticDir: settings.STATIC_DIR,
      insecure: settings.TRIAL_INSECURE,
      trustProxy: settings.TRUST_PROXY,
      tools: settings.TRIAL_TOOLS,
      sendsPerMinute: settings.TRIAL_TOOLS ? 1200 : SENDS_PER_MINUTE,
    },
  }
}
