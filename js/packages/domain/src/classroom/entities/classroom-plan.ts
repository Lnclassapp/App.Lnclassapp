const SCHOOL_TYPES = ["public", "private"] as const
export type ClassroomPlanSchoolType = (typeof SCHOOL_TYPES)[number]

/** seriesId : null pour un niveau du premier cycle. */
export type ClassroomPlanEntry = {
  readonly schoolType: string
  readonly levelId: number
  readonly seriesId: number | null
  readonly count: number
}

/** Barème des classes générées ; une entrée absente est « non définie » (null). ADR-0030, 0058 */
export class ClassroomPlan {
  /** Un établissement mixed suit le barème private (ADR-0030). */
  static readonly SCHOOL_TYPES = SCHOOL_TYPES
  static readonly COUNTS = { min: 0, max: 30 }

  readonly entries: readonly ClassroomPlanEntry[]
  readonly #counts: ReadonlyMap<string, number>

  static schoolTypeFor(schoolType: string): ClassroomPlanSchoolType {
    return schoolType === "public" ? "public" : "private"
  }

  constructor({ entries }: { entries: readonly ClassroomPlanEntry[] }) {
    this.entries = Object.freeze([...entries])
    this.#counts = new Map(entries.map((entry) => [key(entry.schoolType, entry.levelId, entry.seriesId), entry.count]))
  }

  /** null : ligne non définie. */
  count({ schoolType, levelId, seriesId = null }: { schoolType: string; levelId: number; seriesId?: number | null }): number | null {
    return this.#counts.get(key(ClassroomPlan.schoolTypeFor(schoolType), levelId, seriesId)) ?? null
  }
}

const key = (schoolType: string, levelId: number, seriesId: number | null): string => `${schoolType}/${levelId}/${seriesId ?? ""}`
