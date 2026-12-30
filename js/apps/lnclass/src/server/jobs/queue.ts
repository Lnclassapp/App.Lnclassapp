import { log } from "#server/http/log.ts"

/** La file, à part de runner.ts : un dépôt peut l'importer sans charger les routes, qui importent les dépôts. */
export type EnqueueOptions = {
  /** set(wait_until: …). */
  at?: Date
  /** Une seule tâche par clé et par créneau, qui part `delay` secondes après la fin du créneau ; `at` ne sert alors pas. */
  group?: { key: string; seconds: number; delay: number }
  /** Parmi les tâches prêtes de la même file, la plus haute part d'abord ; 0 par défaut. */
  priority?: number
}
type Group = NonNullable<EnqueueOptions["group"]>
/** Les créneaux de pg-boss : comptés depuis 1970. */
export const slotOf = ({ seconds }: Group): number => Math.floor(Date.now() / 1000 / seconds)
export const startOf = (group: Group): Date => new Date(((slotOf(group) + 1) * group.seconds + group.delay) * 1000)

export interface JobQueue {
  /** perform_later. false : la file a refusé la tâche, rien ne la fera tourner ; groupée, déjà en attente vaut true. Une panne lève. */
  enqueue(name: string, payload?: object, options?: EnqueueOptions): Promise<boolean>
}

/** JOBS_ENABLED absent : Rails garde les tâches, rien n'est mis en file. */
const closedQueue: JobQueue = {
  async enqueue(name) {
    log.warn("job_refused", { job: name, hint: "JOBS_ENABLED" })
    return false
  },
}
let queue: JobQueue = closedQueue

/** Pour les ports de file (ImportQueue, PushPass…). Ne s'inscrit pas dans la transaction ouverte : l'appeler après sa validation. */
export const enqueue: JobQueue["enqueue"] = (name, payload, options) => queue.enqueue(name, payload, options)
/** Pour un test : une InlineQueue, ou un faux ; null referme la file. */
export const setQueue = (next: JobQueue | null): void => {
  queue = next ?? closedQueue
}
