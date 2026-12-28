import { databaseTransaction } from "@lnclass/db"
import { AssignPolicy } from "@lnclass/domain/classroom/policies/assign-policy"
import { SetSessionDaysPolicy } from "@lnclass/domain/classroom/policies/set-session-days-policy"
import { systemClock } from "@lnclass/domain/shared/clock"
import { t } from "#i18n/server.ts"
import type { AppContext } from "#server/http/env.ts"
import { AssignmentRepository } from "#server/infrastructure/classroom/repositories/assignment-repository.ts"
import { ClassroomRepository } from "#server/infrastructure/classroom/repositories/classroom-repository.ts"
import { SessionDaysRepository } from "#server/infrastructure/classroom/repositories/session-days-repository.ts"
import { PushPass } from "#server/infrastructure/communication/gateways/push-pass.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"
import { enqueue } from "#server/jobs/runner.ts"

/** Ce que partagent les use cases qui assignent : un exercice seul, ou un devoir composé. */
export const assigningDependencies = () => ({
  classrooms: new ClassroomRepository(),
  assignments: new AssignmentRepository(),
  sessionDays: new SessionDaysRepository(),
  transaction: databaseTransaction,
  policy: new AssignPolicy(),
  sessionDaysPolicy: new SetSessionDaysPolicy(),
  clock: systemClock,
  pushPass: new PushPass({ enqueue: () => enqueue("communication/deliver_push_notifications"), errorReporter }),
})

/** Un refus rendu en place : la notification « Action refusée », l'écran ne bouge pas. */
export const refuse = (c: AppContext, message: string): Response =>
  c.json({ flash: { kind: "alert", message, title: t("classroom.assignments.refusals.title") } }, 422)

/** Le premier motif de « base » d'un refus, sinon son code. */
export function reasonOf(result: { code: string; errors: Readonly<Record<string, readonly unknown[]>> }): string {
  const [reason] = result.errors.base ?? []
  return typeof reason === "string" ? reason : result.code
}
