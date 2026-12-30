import { RecordBehaviorPolicy } from "@lnclass/domain/analytics/policies/record-behavior-policy"
import { RecordBehavior } from "@lnclass/domain/analytics/use-cases/record-behavior"
import { systemClock } from "@lnclass/domain/shared/clock"
import { EventLogRepository } from "#server/infrastructure/analytics/repositories/event-log-repository.ts"

/** Écrit un fait de comportement, une fois l'accès autorisé. */
export const behavior = (): RecordBehavior =>
  new RecordBehavior({ eventLog: new EventLogRepository(), policy: new RecordBehaviorPolicy(), clock: systemClock })
