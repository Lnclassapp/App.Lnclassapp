import type { Level } from "../../catalog/entities/level.ts"
import type { Series } from "../../catalog/entities/series.ts"
import type { TaxonomyLookup } from "../../catalog/entities/taxonomy-lookup.ts"
import type { TaxonomyRepositoryPort } from "../../catalog/ports/taxonomy-repository-port.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { Clock } from "../../shared/clock.ts"
import { failure, type Result, success } from "../../shared/result.ts"
import type { TransactionPort } from "../../shared/transaction-port.ts"
import type { ClassroomPlanLineInput } from "../dtos/classroom-plan-line-input.ts"
import { ClassroomPlan, type ClassroomPlanEntry } from "../entities/classroom-plan.ts"
import { ClassroomPlanLine } from "../entities/default-classroom-plan.ts"
import type { ManageClassroomPlanPolicy } from "../policies/manage-classroom-plan-policy.ts"
import type { ClassroomPlanRepositoryPort } from "../ports/classroom-plan-repository-port.ts"
import { author } from "./support.ts"

type Dependencies = {
  classroomPlan: ClassroomPlanRepositoryPort
  taxonomy: TaxonomyRepositoryPort
  auditLog: AuditLogPort
  transaction: TransactionPort
  policy: ManageClassroomPlanPolicy
  clock: Clock
}

type Input = { actor: Actor | null; levelSlug: string; seriesSlug: string | null; dto: ClassroomPlanLineInput }
type Line = { readonly level: Level; readonly series: Series | null }
type Change = { readonly entry: ClassroomPlanEntry; readonly from: number | null }

/** Une ligne du barème : un niveau du premier cycle (sans série), ou un couple niveau × série liée du second cycle. */
export class UpdateClassroomPlanLine {
  readonly #deps: Dependencies

  constructor(deps: Dependencies) {
    this.#deps = deps
  }

  /** Refus : forbidden, not_found, invalid. Un nombre inchangé n'est ni réécrit ni tracé. */
  async call({ actor, levelSlug, seriesSlug, dto }: Input): Promise<Result<ClassroomPlanLine>> {
    const { classroomPlan, taxonomy, policy } = this.#deps
    const allowed = policy.call({ actor })
    if (!allowed.ok) return allowed
    const line = lineOf(await taxonomy.lookup(), levelSlug, seriesSlug)
    if (line === null) return failure("not_found")
    if (!dto.isValid) return failure("invalid", dto.errors.toRecord())

    const { counts } = dto
    const current = await classroomPlan.plan()
    const slot = { levelId: line.level.id, seriesId: line.series?.id ?? null }
    const changes = ClassroomPlan.SCHOOL_TYPES.map((schoolType) => ({
      entry: { schoolType, ...slot, count: counts[schoolType] },
      from: current.count({ schoolType, ...slot }),
    })).filter(({ entry, from }) => from !== entry.count)
    if (changes.length > 0) await this.#write(author(actor), line, changes)
    return success(new ClassroomPlanLine({ ...line, counts }))
  }

  async #write(actor: Actor, { level, series }: Line, changes: readonly Change[]): Promise<void> {
    const { classroomPlan, auditLog, transaction, clock } = this.#deps
    const at = clock.now()
    await transaction.call(async () => {
      await classroomPlan.save({ entries: changes.map(({ entry }) => entry), at })
      for (const { entry, from } of changes) {
        await auditLog.record({
          action: "classroom_plan.changed",
          actorId: actor.userId,
          at,
          subjectType: "Level",
          subjectId: level.id,
          metadata: {
            school_type: entry.schoolType,
            level: level.slug,
            series: series?.slug ?? null,
            from,
            to: entry.count,
            source: "manual",
          },
        })
      }
    })
  }
}

/** null pour une ligne que le référentiel ne connaît pas. */
function lineOf(lookup: TaxonomyLookup, levelSlug: string, seriesSlug: string | null): Line | null {
  const level = lookup.level(levelSlug)
  if (level === null || level.isFirstCycle !== (seriesSlug === null)) return null
  if (seriesSlug === null) return { level, series: null }

  const series = lookup.findSeries(seriesSlug)
  return series !== null && lookup.isPair(level.id, series.id) ? { level, series } : null
}
