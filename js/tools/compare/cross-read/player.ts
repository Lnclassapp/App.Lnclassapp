import { fork } from "node:child_process"
import { once } from "node:events"
import { join } from "node:path"
import { APP, nodeEnvironment } from "../lib/apps.ts"

/** Une valeur que Node connaît en clair et que Rails doit relire à l'identique. */
export type Expected = { table: string; id: number; column: string; value: string }
type Played = { failure: string | null; expected: Expected[] }
type Order = { job: string; payload: object } | { scenario: string }

/** Le programme qui joue les tâches et les écritures directes de l'app (apps/lnclass/test/cross-read/play.ts), une à la fois. */
export async function startPlayer(database: string): Promise<{
  /** Ce qui se joue sans requête : les tâches à heure fixe et les écritures directes. */
  orders: Order[]
  play(order: Order): Promise<Played>
  stop(): Promise<void>
}> {
  const child = fork(join(APP, "test/cross-read/play.ts"), {
    cwd: APP,
    env: nodeEnvironment(database),
    execArgv: [],
    stdio: ["ignore", "ignore", "inherit", "ipc"],
  })
  // Une seule attente à la fois : un message, ou l'arrêt du programme.
  let waiting = Promise.withResolvers<unknown>()
  child.on("message", (message) => waiting.resolve(message))
  child.on("exit", () => waiting.reject(new Error("cross-read/play.ts s'est arrêté")))
  const next = (): Promise<unknown> => {
    waiting = Promise.withResolvers()
    return waiting.promise
  }
  const { crons, scenarios } = (await next()) as { crons: string[]; scenarios: string[] }
  return {
    orders: [...crons.map((job) => ({ job, payload: {} })), ...scenarios.map((scenario) => ({ scenario }))],
    async play(order) {
      const answer = next()
      child.send(order)
      return (await answer) as Played
    },
    async stop() {
      if (child.exitCode === null && child.kill()) await once(child, "exit")
    },
  }
}
