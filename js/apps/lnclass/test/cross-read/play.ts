import { configureDatabase } from "@lnclass/db"
import { config } from "#server/config.ts"
import { InlineQueue, loadJobs, perform, setQueue } from "#server/jobs/runner.ts"
import { type Expected, SCENARIOS } from "./scenarios.ts"

// Lancé par tools/compare/cross-read.ts : joue pour de vrai, sur la copie, les tâches que l'app a mises en file,
// celles à heure fixe, et les écritures qu'aucune requête de l'outil n'atteint. Un message, une réponse : l'erreur ou null,
// et ce que Rails doit relire en clair.
type Order = { job: string; payload: object } | { scenario: string }
type Ready = { crons: string[]; scenarios: string[] }

configureDatabase(config().database.url)
const jobs = await loadJobs()
setQueue(new InlineQueue(jobs))

async function play(order: Order): Promise<readonly Expected[]> {
  if ("scenario" in order) {
    const scenario = SCENARIOS[order.scenario]
    if (!scenario) throw new Error("scénario inconnu")
    return (await scenario()) ?? []
  }
  const job = jobs.find(({ name }) => name === order.job)
  if (!job) throw new Error("tâche inconnue")
  await perform(job, order.payload)
  return []
}

process.on("message", (order: Order) => {
  void play(order).then(
    (expected) => process.send?.({ failure: null, expected }),
    (error: unknown) => process.send?.({ failure: error instanceof Error ? error.message : String(error), expected: [] }),
  )
})
process.send?.({ crons: jobs.filter((job) => job.cron).map((job) => job.name), scenarios: Object.keys(SCENARIOS) } satisfies Ready)
