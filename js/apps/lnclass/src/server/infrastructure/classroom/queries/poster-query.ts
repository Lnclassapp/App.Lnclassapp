import { db } from "@lnclass/db"
import { SchoolYear } from "@lnclass/domain/classroom/entities/school-year"
import { type CalendarDate, toCalendarDate } from "@lnclass/domain/shared/calendar-date"
import { systemClock } from "@lnclass/domain/shared/clock"
import { compareNaturally } from "./level-classrooms-query.ts"

export type Poster = { classroomName: string; schoolName: string; linkToken: string }

/** Ce que l'affiche A4 d'une classe porte, et le kit des classes ouvertes de l'année d'un établissement. */
export class PosterQuery {
  async forClassroom({ publicId }: { publicId: string }): Promise<Poster | null> {
    return (await posters().where("classrooms.public_id", "=", publicId).executeTakeFirst()) ?? null
  }

  /** Classes ouvertes de l'année en cours, par niveau puis nom (ordre naturel : « 6e 2 » avant « 6e 10 »). */
  async forSchool({ schoolId, today }: { schoolId: number; today?: CalendarDate }): Promise<Poster[]> {
    const rows = await posters()
      .where("classrooms.school_id", "=", schoolId)
      .where("classrooms.status", "=", "active")
      .where("classrooms.school_year", "=", SchoolYear.current(today ?? toCalendarDate(systemClock.now())))
      .select("levels.position")
      .execute()
    return rows
      .sort((a, b) => a.position - b.position || compareNaturally(a.classroomName, b.classroomName))
      .map(({ position: _, ...poster }) => poster)
  }
}

const posters = () =>
  db()
    .selectFrom("classrooms")
    .innerJoin("levels", "levels.id", "classrooms.level_id")
    .innerJoin("schools", "schools.id", "classrooms.school_id")
    .select(["classrooms.name as classroomName", "schools.name as schoolName", "classrooms.link_token as linkToken"])
