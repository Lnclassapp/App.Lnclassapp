import { configureDatabase } from "@lnclass/db"
import { config } from "#server/config.ts"
import { InlineQueue, loadJobs, perform, setQueue } from "#server/jobs/runner.ts"
import { SCENARIOS } from "./scenarios.ts"

// Lancé par tools/compare/cross-read.ts : joue pour de vrai, sur la copie, les tâches que l'app a mises en file,
// celles à heure fixe, et les écritures qu'aucune requête de l'outil n'atteint. Un message, une réponse : null ou l'erreur.
type Order = { job: string; payload: object } | { scenario: string }
type Ready = { crons: string[]; scenarios: string[] }

configureDatabase(config().database.url)
const jobs = await loadJobs()
setQueue(new InlineQueue(jobs))

async function play(order: Order): Promise<void> {
  if ("scenario" in order) return void (await SCENARIOS[order.scenario]?.())
  const job = jobs.find(({ name }) => name === order.job)
  if (!job) throw new Error("tâche inconnue")
  await perform(job, order.payload)
}

process.on("message", (order: Order) => {
  void play(order).then(
    () => process.send?.(null),
    (error: unknown) => process.send?.(error instanceof Error ? error.message : String(error)),
  )
})
process.send?.({ crons: jobs.filter((job) => job.cron).map((job) => job.name), scenarios: Object.keys(SCENARIOS) } satisfies Ready)
