import type { Level } from "../../catalog/entities/level.ts"
import type { Series } from "../../catalog/entities/series.ts"
import type { Actor } from "../../identity/entities/actor.ts"
import type { AuditLogPort } from "../../identity/ports/audit-log-port.ts"
import type { ClassroomPlanRepositoryPort } from "../ports/classroom-plan-repository-port.ts"
import { ClassroomPlan, type ClassroomPlanEntry, type ClassroomPlanSchoolType } from "./classroom-plan.ts"

export type ClassroomPlanCounts = Readonly<Record<ClassroomPlanSchoolType, number>>

type Line = { readonly level: Pick<Level, "id" | "slug">; readonly series: Pick<Series, "id" | "slug"> | null }

/** « Par série » de l'ancien barème : 2nde, 1ère et tout autre niveau du second cycle. */
const PER_SERIES: ClassroomPlanCounts = { public: 6, private: 3 }
/** Tle : les nombres de l'ancien barème par série ; toute autre série prend PER_SERIES. */
const TLE = new Map<string, ClassroomPlanCounts>([
  ["c", { public: 2, private: 1 }],
  ["d", { public: 6, private: 3 }],
  ["a1", { public: 3, private: 2 }],
  ["a2", { public: 2, private: 2 }],
])
/** Premier cycle : seulement les codes de l'ancien barème ; un autre niveau n'a pas de règle sûre et reste non défini. */
const FIRST_CYCLE = new Map<string, ClassroomPlanCounts>([
  ["6eme", { public: 4, private: 2 }],
  ["5eme", { public: 4, private: 2 }],
  ["4eme", { public: 10, private: 4 }],
  ["3eme", { public: 10, private: 4 }],
])

/** Nombres par défaut d'une ligne nouvelle du barème ; une ligne existante n'est jamais écrasée (ADR-0058). */
export const ClassroomPlanDefaults = {
  PER_SERIES,
  TLE,
  FIRST_CYCLE,

  /** series : null pour un niveau du premier cycle. → null : aucune règle */
  countsFor({ level, series }: Line): ClassroomPlanCounts | null {
    if (series === null) return FIRST_CYCLE.get(level.slug) ?? null
    return level.slug === "tle" ? (TLE.get(series.slug) ?? PER_SERIES) : PER_SERIES
  },

  /** Les entrées à créer : un nombre par type encore absent du barème (même 0 n'est jamais écrasé). */
  missingEntries({ plan, level, series }: Line & { plan: ClassroomPlan }): readonly ClassroomPlanEntry[] {
    const counts = ClassroomPlanDefaults.countsFor({ level, series })
    if (counts === null) return []

    const seriesId = series?.id ?? null
    return ClassroomPlan.SCHOOL_TYPES.filter((schoolType) => plan.count({ schoolType, levelId: level.id, seriesId }) === null).map(
      (schoolType) => ({ schoolType, levelId: level.id, seriesId, count: counts[schoolType] }),
    )
  },

  /** Écrit les entrées manquantes et trace chacune (source « auto »). */
  async fill({
    classroomPlan,
    auditLog,
    actor,
    level,
    series,
    at,
  }: Line & {
    classroomPlan: ClassroomPlanRepositoryPort
    auditLog: Pick<AuditLogPort, "record">
    actor: Pick<Actor, "userId">
    at: Date
  }): Promise<readonly ClassroomPlanEntry[]> {
    const entries = ClassroomPlanDefaults.missingEntries({ plan: await classroomPlan.plan(), level, series })
    if (entries.length === 0) return entries

    await classroomPlan.save({ entries, at })
    for (const entry of entries) {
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
          from: null,
          to: entry.count,
          source: "auto",
        },
      })
    }
    return entries
  },
}
