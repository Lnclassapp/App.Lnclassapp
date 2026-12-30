import type { ExerciseSessionsTable, UsersTable } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import type { Insertable } from "kysely"
import { attempt, done, join } from "../../../assessment/queries/support.ts"
import { createClassroom, createCourse, createEssential, createLevel, exerciseOf } from "../../../catalog/queries/support.ts"
import { ago, assign, createMaterial } from "../../../classroom/queries/reads-support.ts"
import { clientFor } from "../../../support/index.ts"

type Id = { id: number }
export type AssignInput = Parameters<typeof assign>[2]
type CopyInput = Partial<Insertable<ExerciseSessionsTable>> & { blank?: boolean }

/** Aya Kouassi est en Tle D 1 au Lycée Classique ; la leçon « Génétique » (SVT) de son niveau a la fiche « La méiose ». */
export async function ayaInClass() {
  const school = await create("schools", { name: "Lycée Classique" })
  const level = await createLevel("Tle")
  const classroom = await createClassroom({ school_id: school.id, level_id: level.id, name: "Tle D 1", school_year: "2026-2027" })
  const svt = await createMaterial("SVT")
  const course = await createCourse({ material: svt, level, name: "Génétique" })
  const essential = await createEssential(course, { name: "La méiose" })
  const pupil = async (attributes: Partial<Insertable<UsersTable>> = {}, joined_via = "standard") => {
    const user = await create("users", { role: "student", ...attributes })
    await create("classroom_students", { classroom_id: classroom.id, student_id: user.id, primary: true, joined_via })
    return user
  }
  const aya = await pupil({ first_name: "Aya", last_name: "Kouassi" })
  const exercise = (title: string, given: Parameters<typeof exerciseOf>[1] = {}) => exerciseOf(essential, { title, ...given })
  return {
    school,
    level,
    classroom,
    svt,
    course,
    essential,
    aya,
    pupil,
    exercise,
    client: await clientFor(aya),
    /** Un exercice de la fiche, assigné à la classe. */
    assigned: async (title: string, { questions = 2, ...given }: AssignInput & { questions?: number } = {}) => {
      const row = await exercise(title, { questions })
      await assign(classroom, row, { assigned_at: ago(3), ...given })
      return row
    },
    /** Une copie rendue, avec une réponse sauf `blank`. */
    completed: async ({ id }: Id, score: number, { blank = false, ...given }: CopyInput = {}) => {
      const copy = await done(aya.id, id, score, given)
      if (!blank) await attempt(copy)
      return copy
    },
  }
}

/** Un élève dont la classe principale est archivée. */
export async function studentOfArchivedClass() {
  const user = await create("users", { role: "student" })
  await join((await createClassroom({ status: "archived" })).id, user.id, { primary: true })
  return user
}
