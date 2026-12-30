import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { SchoolHolidayInput } from "../dtos/school-holiday-input.ts"
import { SchoolHoliday } from "../entities/school-holiday.ts"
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

export class AddSchoolHoliday {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : forbidden, invalid. */
  async call({ actor, dto }: { actor: Actor | null; dto: SchoolHolidayInput }): Promise<Result<SchoolHoliday>> {
    const allowed = this.#deps.policy.call({ actor })
    if (!allowed.ok) return allowed
    const { startsOn, endsOn, label, errors } = dto
    if (!errors.empty || startsOn === null || endsOn === null || label === null) return failure("invalid", errors.toRecord())

    const holiday = new SchoolHoliday({ startsOn, endsOn, label })
    return this.#deps.transaction.call(() => this.#store(actor, holiday))
  }

  async #store(actor: Actor | null, holiday: SchoolHoliday): Promise<Result<SchoolHoliday>> {
    const added = await this.#deps.holidays.add({ holiday })
    if (!added.ok) return added

    await this.#deps.auditLog.record({
      action: "school.changed",
      actorId: author(actor).userId,
      at: this.#deps.clock.now(),
      subjectType: "SchoolHoliday",
      subjectId: added.value.id,
      metadata: { change: "holiday.added", label: holiday.label, starts_on: holiday.startsOn, ends_on: holiday.endsOn },
    })
    return added
  }
}
