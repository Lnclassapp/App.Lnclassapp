import type { Actor } from "../../identity/entities/actor.ts"
import type { CalendarDate } from "../../shared/calendar-date.ts"
import { type Result, success } from "../../shared/result.ts"
import type { UserUsage } from "../entities/user-usage.ts"
import type { ReadCockpitPolicy } from "../policies/read-cockpit-policy.ts"
import type { UserUsageChoice, UserUsageFilters, UserUsagePage, UserUsageReadPort, UserUsageRole } from "../ports/user-usage-read-port.ts"

const PER = 50

export type ListUsersValue = {
  readonly role: UserUsageRole
  readonly filters: UserUsageFilters
  readonly rows: readonly UserUsage[]
  readonly total: number
  readonly page: number
  readonly pages: number
  readonly measuredSince: CalendarDate | null
  readonly schools: readonly UserUsageChoice[]
  readonly classrooms: readonly UserUsageChoice[]
}

type Users = Pick<UserUsageReadPort, "page" | "schools" | "classrooms" | "measuredSince">

const known = (choices: readonly UserUsageChoice[], publicId: string | null): string | null =>
  choices.some((choice) => choice.publicId === publicId) ? publicId : null

const pagesOf = (total: number): number => Math.max(Math.ceil(total / PER), 1)

/** La liste de l'onglet « Utilisateurs » : un filtre inconnu est ignoré, la classe ne vaut que pour les élèves d'un établissement connu. */
export class ListUsers {
  static readonly PER = PER
  readonly #users: Users
  readonly #policy: ReadCockpitPolicy

  constructor({ users, policy }: { users: Users; policy: ReadCockpitPolicy }) {
    this.#users = users
    this.#policy = policy
  }

  /** page ≥ 1. */
  async call(input: {
    actor: Actor | null
    role: UserUsageRole
    filters: UserUsageFilters
    page: number
    today: CalendarDate
  }): Promise<Result<ListUsersValue>> {
    const { role, today } = input
    const allowed = this.#policy.call(input)
    if (!allowed.ok) return allowed

    const schools = await this.#users.schools({ role })
    const school = known(schools, input.filters.school)
    const classrooms = school && role === "students" ? await this.#users.classrooms({ schoolPublicId: school }) : []
    const filters = { ...input.filters, school, classroom: known(classrooms, input.filters.classroom) }
    const { rows, total, page } = await this.#read({ role, filters, page: input.page, today })
    const measuredSince = await this.#users.measuredSince()
    return success({ role, filters, rows, total, page, pages: pagesOf(total), measuredSince, schools, classrooms })
  }

  /** Une page au-delà de la dernière retombe sur la dernière (le total n'est connu qu'à la lecture). */
  async #read(input: {
    role: UserUsageRole
    filters: UserUsageFilters
    page: number
    today: CalendarDate
  }): Promise<UserUsagePage & { page: number }> {
    const result = await this.#users.page({ ...input, per: PER })
    const last = pagesOf(result.total)
    if (input.page <= last) return { ...result, page: input.page }
    return { ...(await this.#users.page({ ...input, page: last, per: PER })), page: last }
  }
}
