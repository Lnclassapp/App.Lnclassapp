import { afterCommit } from "@lnclass/db"
import { config } from "#server/config.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { enqueue } from "#server/jobs/queue.ts"

/** events : un devoir donné ou une copie finie. full : ce qui change aussi l'état des classes. */
type Pass = "events" | "full"
/** Au plus un envoi par demi-minute. Le passage ne promet que ce qui a une minute : il part un peu après. */
const SLOT = { seconds: 30, delay: 65 }
/**
 * Du même créneau, le passage complet part d'abord : HQ reçoit les classes avant la promesse. Limite acceptée : une classe changée dans
 * les premières secondes du créneau suivant peut encore être promise par « events » une demi-minute avant d'être envoyée.
 */
const PRIORITY: Record<Pass, number> = { events: 0, full: 1 }

/**
 * Demande un envoi à HQ (SendFactsToHqJob) après le commit ; une transaction annulée ne demande rien. Personne ne l'attend, et la
 * file indisponible est signalée, jamais levée : le passage de contrôle rattrape. Sans HQ, rien.
 */
export function requestHqPass(pass: Pass): void {
  if (!config().hq) return
  void afterCommit(() => void send(pass))
}

async function send(pass: Pass): Promise<void> {
  try {
    const payload = pass === "events" ? { only: "events" } : {}
    await enqueue("analytics/send_facts_to_hq", payload, { group: { key: pass, ...SLOT }, priority: PRIORITY[pass] })
  } catch (error) {
    errorReporter.report(error, { handled: true, context: { port: "HqPass" } })
  }
}
