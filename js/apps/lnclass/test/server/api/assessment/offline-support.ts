import { Access } from "@lnclass/domain/billing/entities/access"
import { vi } from "vitest"
import { StudentAccessQuery } from "#server/infrastructure/billing/queries/student-access-query.ts"
import { errorReporter } from "#server/infrastructure/health/error-reporter.ts"

/** L'élève n'a plus d'abonnement. */
export const blockAccess = (): void =>
  void vi
    .spyOn(StudentAccessQuery.prototype, "call")
    .mockResolvedValue(new Access({ status: "blocked", daysLeft: 0, subscribedUntil: null }))

type Report = [error: unknown, options: { context?: object }]
/** Les erreurs signalées, avec leur contexte. */
export function reports(): Report[] {
  const calls: Report[] = []
  vi.spyOn(errorReporter, "report").mockImplementation((error, options) => void calls.push([error, options ?? {}]))
  return calls
}
