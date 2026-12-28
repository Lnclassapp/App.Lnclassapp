import type { Level } from "../../catalog/entities/level.ts"
import type { Series } from "../../catalog/entities/series.ts"
import type { TaxonomyLookup } from "../../catalog/entities/taxonomy-lookup.ts"
import { ClassroomNumbering } from "./classroom-numbering.ts"
import type { ClassroomPlan, ClassroomPlanSchoolType } from "./classroom-plan.ts"

export type GeneratedClassroom = { readonly name: string; readonly levelId: number; readonly seriesId: number | null }

/** skipped : niveaux (« 1ere ») et couples (« tle/e ») sans nombre au barème, ou niveau du second cycle sans série : sautés et comptés au rapport. */
export type ClassroomGeneration = {
  readonly rows: readonly GeneratedClassroom[]
  readonly skipped: { readonly levels: readonly string[]; readonly series: readonly string[] }
}

export type ClassroomPlanLineCounts = Readonly<Record<ClassroomPlanSchoolType, number | null>>

/** Une ligne du barème : un niveau du premier cycle (series null), un couple niveau × série liée, ou un niveau du second cycle sans série. */
export class ClassroomPlanLine {
  readonly level: Level
  readonly series: Series | null
  readonly counts: ClassroomPlanLineCounts

  constructor({ level, series, counts }: { level: Level; series: Series | null; counts: ClassroomPlanLineCounts }) {
    this.level = level
    this.series = series
    this.counts = counts
  }

  get isUnlinked(): boolean {
    return !this.level.isFirstCycle && this.series === null
  }

  get isUndefined(): boolean {
    return !this.isUnlinked && Object.values(this.counts).includes(null)
  }

  get name(): string {
    return lineName(this.level, this.series)
  }

  get key(): string {
    return this.series === null ? this.level.slug : `${this.level.slug}_${this.series.slug}`
  }

  get levelSlug(): string {
    return this.level.slug
  }

  get seriesSlug(): string | null {
    return this.series?.slug ?? null
  }
}

const CYCLES = ["first", "both"] as const
type CycleTotals = Readonly<Record<(typeof CYCLES)[number], number>>

/** totals : par type d'établissement, le collège (first) et le lycée (both). */
export class ClassroomPlanSheet {
  readonly lines: readonly ClassroomPlanLine[]
  readonly totals: Readonly<Record<ClassroomPlanSchoolType, CycleTotals>>

  constructor({ lines, totals }: Pick<ClassroomPlanSheet, "lines" | "totals">) {
    this.lines = lines
    this.totals = totals
  }

  get undefinedCount(): number {
    return this.lines.filter((line) => line.isUndefined).length
  }
}

/** Classes générées pour un établissement, fonction pure du référentiel et du barème reçu ; feuille de l'écran du barème (ADR-0030, 0058). */
export const DefaultClassroomPlan = {
  CYCLES,

  /** Un collège (cycle first) ne prend que les niveaux du premier cycle. */
  rowsFor({
    school,
    lookup,
    plan,
  }: {
    school: { readonly schoolType: string; readonly cycle: string }
    lookup: TaxonomyLookup
    plan: ClassroomPlan
  }): ClassroomGeneration {
    const rows: GeneratedClassroom[] = []
    const levels: string[] = []
    const seriesPairs: string[] = []
    for (const [level, series] of slots(lookup)) {
      if (school.cycle === "first" && !level.isFirstCycle) continue
      if (!level.isFirstCycle && series === null) {
        levels.push(level.slug)
        continue
      }
      const count = plan.count({ schoolType: school.schoolType, levelId: level.id, seriesId: series?.id ?? null })
      if (count !== null) rows.push(...rowsOf(level, series, count))
      else if (series === null) levels.push(level.slug)
      else seriesPairs.push(`${level.slug}/${series.slug}`)
    }
    return { rows, skipped: { levels, series: seriesPairs } }
  },

  /** La feuille de l'écran : les lignes du référentiel avec leurs deux nombres, et le total par établissement. */
  sheet({ plan, lookup }: { plan: ClassroomPlan; lookup: TaxonomyLookup }): ClassroomPlanSheet {
    const lines = slots(lookup).map(([level, series]) => {
      const count = (schoolType: string): number | null => plan.count({ schoolType, levelId: level.id, seriesId: series?.id ?? null })
      return new ClassroomPlanLine({ level, series, counts: { public: count("public"), private: count("private") } })
    })
    const total = (schoolType: string, cycle: string): number =>
      DefaultClassroomPlan.rowsFor({ school: { schoolType, cycle }, lookup, plan }).rows.length
    const totals = (schoolType: string): CycleTotals => ({ first: total(schoolType, "first"), both: total(schoolType, "both") })
    return new ClassroomPlanSheet({ lines, totals: { public: totals("public"), private: totals("private") } })
  },
}

/** Par position : un niveau du premier cycle, chaque série liée d'un niveau du second, ou [niveau, null] pour un niveau du second sans série. */
function slots(lookup: TaxonomyLookup): (readonly [Level, Series | null])[] {
  return [...lookup.levels]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .flatMap((level): (readonly [Level, Series | null])[] => {
      const linked = level.isFirstCycle ? [] : lookup.seriesFor(level.id)
      return linked.length === 0 ? [[level, null]] : linked.map((series) => [level, series] as const)
    })
}

/** Noms toujours espacés : « 6ème 1 », « Tle D 3 », « Tle A1 2 ». */
const rowsOf = (level: Level, series: Series | null, count: number): GeneratedClassroom[] =>
  Array.from({ length: count }, (_, index) => ({
    name: `${lineName(level, series)} ${index + 1}`,
    levelId: level.id,
    seriesId: series?.id ?? null,
  }))

const lineName = (level: Level, series: Series | null): string =>
  ClassroomNumbering.prefix({ levelName: level.name, seriesName: series?.name ?? null })
