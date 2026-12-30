import { spawn } from "node:child_process"
import { once } from "node:events"
import { createInterface } from "node:readline"
import { databaseUrl, HERE } from "../lib/settings.ts"
import type { Expected } from "./player.ts"

/** Les lignes à relire, les instants (millisecondes) que Node vient d'envoyer, et les valeurs qu'il connaît en clair. */
type Question = {
  tables: Readonly<Record<string, readonly string[]>>
  instants: readonly number[]
  expected: readonly Expected[]
}
type Answer = { read: Record<string, number>; problems: string[] }

/** Le Rails qui relit (rails/cross_read.rb), sur la même copie. */
export async function startReader(database: string): Promise<{
  /** Les colonnes chiffrées ou en JSON des modèles : « table.colonne ». */
  sensitive: string[]
  read(question: Question): Promise<Answer>
  stop(): Promise<void>
}> {
  const child = spawn(
    "bash",
    ["-c", `. "${HERE}/rails/env.sh" && cd "$REF/rails" && exec bundle exec rails runner "${HERE}/rails/cross_read.rb"`],
    { stdio: ["pipe", "pipe", "inherit"], env: { ...process.env, DATABASE_URL: databaseUrl(database) } },
  )
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  const next = async (): Promise<string> => {
    const { value, done } = await lines.next()
    if (done) throw new Error("rails/cross_read.rb s'est arrêté")
    return value
  }
  // Rails ou une bibliothèque peut parler avant.
  while ((await next()) !== "prêt");
  const sensitive = JSON.parse(await next()) as string[]
  return {
    sensitive,
    async read(question) {
      if (Object.keys(question.tables).length === 0) return { read: {}, problems: [] }
      child.stdin.write(`${JSON.stringify(question)}\n`)
      return JSON.parse(await next()) as Answer
    },
    async stop() {
      child.stdin.end()
      if (child.exitCode === null) await once(child, "exit")
    },
  }
}
