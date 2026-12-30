import { type DB, db, sql } from "@lnclass/db"
import { DefaultClassroomPlan } from "@lnclass/domain/classroom/entities/default-classroom-plan"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { ClassroomPlanRepository } from "../../classroom/repositories/classroom-plan-repository.ts"
import { TaxonomyRepository } from "../repositories/taxonomy-repository.ts"
import { ImportReportsQuery } from "./import-reports-query.ts"

export type TeamHomeLevelRow = { slug: string; name: string; seriesNames: string[] }
export type TeamHomeCourseRow = {
  slug: string
  name: string
  status: string
  levelName: string
  materialName: string
  materialCategory: string
  updatedAt: Date
}
export type TeamHomeExerciseRow = { publicId: string; title: string; status: string; essentialName: string; updatedAt: Date }
/** filename : null tant que le fichier source n'est pas attaché. */
export type TeamHomeImportRow = { publicId: string; kind: string; status: string; filename: string | null; updatedAt: Date }
export type TeamHomeRow = {
  drenasCount: number
  schoolsCount: number
  classroomsCount: number
  levels: TeamHomeLevelRow[]
  seriesCount: number
  materialsCount: number
  classroomPlanTotal: number
  recentCourses: TeamHomeCourseRow[]
  recentExercises: TeamHomeExerciseRow[]
  recentImports: TeamHomeImportRow[]
}

const RECENT = 5

const count = async (table: keyof DB): Promise<number> => {
  const row = await db()
    .selectFrom(table)
    .select((eb) => eb.fn.countAll<number>().as("count"))
    .executeTakeFirstOrThrow()
  return row.count
}

/** L'accueil de l'équipe (TR-09, CA-25) : lecture directe des tables, sans cache ; un compteur suit la dernière création. */
export class TeamHomeQuery {
  /** today : fixe l'année scolaire des classes comptées (ADR-0041). */
  async call({ today = toCalendarDate(new Date()) }: { today?: CalendarDate } = {}): Promise<TeamHomeRow> {
    return {
      drenasCount: await count("drenas"),
      schoolsCount: await count("schools"),
      classroomsCount: await this.classroomsCount(today),
      levels: await this.levels(),
      seriesCount: await count("series"),
      materialsCount: await count("materials"),
      classroomPlanTotal: await this.classroomPlanTotal(),
      recentCourses: await this.recentCourses(),
      recentExercises: await this.recentExercises(),
      recentImports: await this.recentImports(),
    }
  }

  // Les trois listes récentes sont aussi lues seules, par le cadre différé de l'activité.
  recentCourses(): Promise<TeamHomeCourseRow[]> {
    return db()
      .selectFrom("courses")
      .innerJoin("levels", "levels.id", "courses.level_id")
      .innerJoin("materials", "materials.id", "courses.material_id")
      .orderBy("courses.updated_at", "desc")
      .orderBy("courses.id", "desc")
      .limit(RECENT)
      .select([
        "courses.slug",
        "courses.name",
        "courses.status",
        "levels.name as levelName",
        "materials.name as materialName",
        "materials.category as materialCategory",
        "courses.updated_at as updatedAt",
      ])
      .execute()
  }

  recentExercises(): Promise<TeamHomeExerciseRow[]> {
    return db()
      .selectFrom("exercises")
      .innerJoin("courses", "courses.id", "exercises.course_id")
      .leftJoin("essentials", "essentials.id", "exercises.essential_id")
      .orderBy("exercises.updated_at", "desc")
      .orderBy("exercises.id", "desc")
      .limit(RECENT)
      .select([
        "exercises.public_id as publicId",
        "exercises.title",
        "exercises.status",
        sql<string>`COALESCE(essentials.name, courses.name)`.as("essentialName"),
        "exercises.updated_at as updatedAt",
      ])
      .execute()
  }

  recentImports(): Promise<TeamHomeImportRow[]> {
    return db()
      .selectFrom("import_reports")
      .orderBy("updated_at", "desc")
      .orderBy("id", "desc")
      .limit(RECENT)
      .select(["public_id as publicId", "kind", "status", ImportReportsQuery.FILENAME.as("filename"), "updated_at as updatedAt"])
      .execute()
  }

  private async classroomsCount(today: CalendarDate): Promise<number> {
    const row = await db()
      .selectFrom("classrooms")
      .where("status", "=", "active")
      .where("school_year", "=", SchoolYear.current(today))
      .select((eb) => eb.fn.countAll<number>().as("count"))
      .executeTakeFirstOrThrow()
    return row.count
  }

  /** Classes d'un lycée public selon le barème actuel (ADR-0058) : la tuile « Barème des classes ». */
  private async classroomPlanTotal(): Promise<number> {
    const plan = await new ClassroomPlanRepository().plan()
    return DefaultClassroomPlan.sheet({ plan, lookup: await new TaxonomyRepository().lookup() }).totals.public.both
  }

  private async levels(): Promise<TeamHomeLevelRow[]> {
    const linked = await db()
      .selectFrom("level_series")
      .innerJoin("series", "series.id", "level_series.series_id")
      .orderBy("series.name")
      .select(["level_series.level_id", "series.name"])
      .execute()
    const series = Map.groupBy(linked, (row) => row.level_id)
    const levels = await db().selectFrom("levels").orderBy("position").select(["id", "slug", "name"]).execute()
    return levels.map(({ id, slug, name }) => ({ slug, name, seriesNames: (series.get(id) ?? []).map((row) => row.name) }))
  }
}
