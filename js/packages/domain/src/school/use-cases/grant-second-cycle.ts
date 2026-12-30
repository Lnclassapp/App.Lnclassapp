import type { TaxonomyLookup } from "../../catalog/entities/taxonomy-lookup.ts"
import type { TaxonomyRepositoryPort } from "../../catalog/ports/taxonomy-repository-port.ts"
import type { ClassroomPlan } from "../../classroom/entities/classroom-plan.ts"
import { DefaultClassroomPlan } from "../../classroom/entities/default-classroom-plan.ts"
import { SchoolYear } from "../../classroom/entities/school-year.ts"
import type { ClassroomPlanRepositoryPort } from "../../classroom/ports/classroom-plan-repository-port.ts"
import type { ClassroomRepositoryPort } from "../../classroom/ports/classroom-repository-port.ts"
import { toCalendarDate } from "../../shared/calendar-date.ts"
import type { Clock } from "../../shared/clock.ts"
import { newPublicId } from "../../shared/public-id.ts"
import { type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { School } from "../entities/school.ts"
import type { SchoolRepositoryPort } from "../ports/school-repository-port.ts"

/** failed : les public_id des établissements restés au premier cycle. */
export type Summary = { readonly schools: number; readonly classrooms: number; readonly failed: readonly string[] }

type Dependencies = {
  schools: SchoolRepositoryPort
  classrooms: ClassroomRepositoryPort
  taxonomy: TaxonomyRepositoryPort
  classroomPlan: ClassroomPlanRepositoryPort
  transaction: TransactionPort
  clock: Clock
  /** Les tests la réduisent. */
  batchSize?: number
}

type Grant = {
  readonly at: Date
  readonly schoolYear: string
  readonly lookup: TaxonomyLookup
  readonly plan: ClassroomPlan
  readonly secondCycleIds: ReadonlySet<number>
}

/** Réparation unique : passe les établissements au premier cycle seul en « both » et leur génère le second cycle manquant. */
export class GrantSecondCycle {
  static readonly BATCH_SIZE = 200
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /**
   * Chaque établissement est entier ou pas du tout : un refus de la base le met dans failed, les autres continuent. Seules les
   * classes du second cycle sont ajoutées : une classe du premier cycle retirée à la main n'est pas recréée. Rejouable : un
   * établissement réparé n'est plus au premier cycle.
   */
  async call(): Promise<Result<Summary>> {
    const { schools, taxonomy, classroomPlan, transaction, clock, batchSize: limit = GrantSecondCycle.BATCH_SIZE } = this.#deps
    const at = clock.now()
    const lookup = await taxonomy.lookup()
    const secondCycleIds = new Set(lookup.levels.filter((level) => !level.isFirstCycle).map(({ id }) => id))
    const grant = { at, schoolYear: SchoolYear.current(toCalendarDate(at)), lookup, plan: await classroomPlan.plan(), secondCycleIds }
    const failed: string[] = []
    let repaired = 0
    let classrooms = 0
    let afterId = 0
    while (true) {
      const batch = await schools.firstCycleAfter({ afterId, limit })
      const last = batch.at(-1)
      if (last === undefined) return success({ schools: repaired, classrooms, failed })

      for (const school of batch) {
        const outcome = await transaction.attempt(() => this.#grant(school, grant))
        if (outcome.ok && outcome.value !== null) {
          repaired += 1
          classrooms += outcome.value
        } else {
          failed.push(school.publicId)
        }
      }
      afterId = last.id
    }
  }

  /** → le nombre de classes créées ; null : école non enregistrée, rien n'a été écrit. */
  async #grant(school: School, { at, schoolYear, lookup, plan, secondCycleIds }: Grant): Promise<number | null> {
    const { schools, classrooms } = this.#deps
    school.cycle = "both"
    if (!(await schools.update({ school })).ok) return null

    const schoolId = school.id
    const taken = await classrooms.namesIn({ schoolId, schoolYear })
    const rows = DefaultClassroomPlan.rowsFor({ school, lookup, plan })
      .rows.filter(({ levelId, name }) => secondCycleIds.has(levelId) && !taken.has(name))
      .map((row) => ({ ...row, schoolId, schoolYear, publicId: newPublicId() }))
    return classrooms.insertGenerated({ rows, at })
  }
}
