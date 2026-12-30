import { spawn } from "node:child_process"
import { once } from "node:events"
import { createInterface } from "node:readline"
import { databaseUrl, HERE } from "../lib/settings.ts"

type Answer = { read: Record<string, number>; problems: string[] }

/** Le Rails qui relit (rails/cross_read.rb), sur la même copie. */
export async function startReader(database: string): Promise<{
  read(ids: Readonly<Record<string, readonly string[]>>): Promise<Answer>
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
  return {
    async read(ids) {
      if (Object.keys(ids).length === 0) return { read: {}, problems: [] }
      child.stdin.write(`${JSON.stringify(ids)}\n`)
      return JSON.parse(await next()) as Answer
    },
    async stop() {
      child.stdin.end()
      if (child.exitCode === null) await once(child, "exit")
    },
  }
}
