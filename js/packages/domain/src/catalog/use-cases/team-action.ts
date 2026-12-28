import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { type Failure, failure, type Result, type Success, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { TaxonomyRepositoryPort } from "../ports/taxonomy-repository-port.ts"

export type TeamPolicy = { call(input: { actor: Actor | null }): Result<unknown> }

/** Un geste de l'équipe, inscrit au journal dans la même transaction que son écriture. */
export type JournaledAction = { auditLog: AuditLogPort; transaction: TransactionPort; policy: TeamPolicy; clock: Clock }
export type TaxonomyAction = JournaledAction & { taxonomy: TaxonomyRepositoryPort }

/** L'acteur que la policy autorise, ou son refus. */
export function authorize(policy: TeamPolicy, actor: Actor | null): Success<Actor> | Failure {
  const allowed = policy.call({ actor })
  if (!allowed.ok) return allowed
  return actor === null ? failure("forbidden") : success(actor)
}

/** Un changement du référentiel, au journal. */
export async function recordTaxonomyChange(
  { auditLog, clock }: TaxonomyAction,
  change: { actor: Actor; type: "Level" | "Series" | "Material"; id: number | null; metadata: Record<string, unknown>; at?: Date },
): Promise<void> {
  await auditLog.record({
    action: "taxonomy.changed",
    actorId: change.actor.userId,
    at: change.at ?? clock.now(),
    subjectType: change.type,
    subjectId: change.id,
    metadata: change.metadata,
  })
}
