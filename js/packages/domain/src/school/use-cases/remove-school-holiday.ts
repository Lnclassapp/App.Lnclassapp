import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import type { Result } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { SchoolHoliday } from "../entities/school-holiday.ts"
import type { ManageSchoolHolidaysPolicy } from "../policies/manage-school-holidays-policy.ts"
import type { SchoolHolidayRepository } from "../ports/school-holiday-repository.ts"
import { author } from "./support.ts"

type Dependencies = {
  holidays: SchoolHolidayRepository
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: ManageSchoolHolidaysPolicy
  clock: Clock
}

export class RemoveSchoolHoliday {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Rend la période retirée. Refus : forbidden, not_found. */
  async call({ actor, publicId }: { actor: Actor | null; publicId: string }): Promise<Result<SchoolHoliday>> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed

    return this.#deps.transaction.call(async () => {
      const removed = await this.#deps.holidays.remove({ publicId })
      if (!removed.ok) return removed

      await this.#deps.auditLog.record({
        action: "school.changed",
        actorId: author(actor).userId,
        at: this.#deps.clock.now(),
        subjectType: "SchoolHoliday",
        subjectId: removed.value.id,
        metadata: { change: "holiday.removed", label: removed.value.label },
      })
      return removed
    })
  }
}
