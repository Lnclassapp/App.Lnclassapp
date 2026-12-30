import { spawn } from "node:child_process"
import { once } from "node:events"
import { createInterface } from "node:readline"
import { SESSION_COOKIE } from "../../src/index.ts"

export const REPO = new URL("../../../../../", import.meta.url)

/** Commande à lancer depuis la racine du dépôt. LNCLASS_RUBY remplace « bundle exec ruby ». */
export const rubyCommand = (script: string): [string, ...string[]] => {
  const [command = "bundle", ...args] = (process.env.LNCLASS_RUBY ?? "bundle exec ruby").split(" ")
  return [command, ...args, `js/packages/rails-compat/test/rails/${script}`]
}

export type RailsReply = { status: number; body: string; session: string | undefined }
export type RailsCall = {
  method: string
  path: string
  session?: string | undefined
  headers?: Record<string, string>
  form?: Record<string, string>
}
export type RailsServer = { baseUrl: string; call: (call: RailsCall) => Promise<RailsReply>; stop: () => Promise<void> }

/** Démarre test/rails/server.rb sur un port libre. */
export const startRails = async (): Promise<RailsServer> => {
  const [command, ...args] = rubyCommand("server.rb")
  const child = spawn(command, args, {
    cwd: REPO,
    stdio: ["pipe", "pipe", "inherit"],
  })
  const exited = once(child, "exit")
  const port = await Promise.race([portOf(child.stdout), exited.then(() => null)])
  if (port === null) throw new Error("Rails n'a pas démarré")
  const baseUrl = `http://127.0.0.1:${port}`
  return {
    baseUrl,
    async call({ method, path, session, headers = {}, form }) {
      const response = await fetch(baseUrl + path, {
        method,
        redirect: "manual",
        headers: { ...headers, ...(session === undefined ? {} : { cookie: `${SESSION_COOKIE}=${session}` }) },
        ...(form && { body: new URLSearchParams(form) }),
      })
      const cookie = response.headers.getSetCookie().find((line) => line.startsWith(`${SESSION_COOKIE}=`))
      return { status: response.status, body: await response.text(), session: cookie?.slice(SESSION_COOKIE.length + 1).split(";")[0] }
    },
    async stop() {
      child.stdin.end()
      await exited
    },
  }
}

const portOf = async (output: NodeJS.ReadableStream): Promise<string | null> => {
  for await (const line of createInterface({ input: output })) {
    const port = /^port (\d+)$/.exec(line)?.[1]
    if (port) return port
  }
  return null
}
