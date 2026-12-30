import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { StudentArchiveModel } from "#contracts/classroom/student-archives.ts"
import studentArchives from "#server/api/classroom/student-archives.routes.ts"
import { StudentArchiveQuery } from "#server/infrastructure/classroom/queries/student-archive-query.ts"
import { leave } from "../../../assessment/queries/support.ts"
import { createClassroom, createLevel } from "../../../catalog/queries/support.ts"
import { clock } from "../../../classroom/queries/reads-support.ts"
import { type Client, clientFor, expectRights, testApp, withDatabase } from "../../../support/index.ts"
import { ayaInClass } from "./student-support.ts"

withDatabase()
testApp(studentArchives)
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const PATH = "/api/students/archive"
const read = async (client: Client) => (await client.get<StudentArchiveModel>(PATH)).json

describe("GET /students/archive", () => {
  it(
    "les droits",
    inRollback(() => expectRights(`GET ${PATH}`, { visitor: 401, student: 200, teacher: 403, school_admin: 403, team: 403 })),
  )

  it(
    "un élève sans rien : une archive vide",
    inRollback(async () => {
      clock("2026-10-16T09:00:00Z")
      const client = await clientFor(await create("users", { role: "student" }))
      expect(await read(client)).toEqual({ today: "2026-10-16", completedCount: 0, results: [], classrooms: [] })
    }),
  )

  it(
    "sans classe active : ses exercices rendus, au jour près, sans aucun identifiant ni lien",
    inRollback(async () => {
      const { client, aya, exercise, completed } = await ayaInClass()
      const fractions = await exercise("Fractions")
      await completed(fractions, 75, { completed_at: new Date("2026-03-12T10:00:00Z") })
      await completed(fractions, 0, { blank: true, completed_at: new Date("2026-03-08T09:00:00Z") })
      await leave(aya.id)
      const row = { exerciseTitle: "Fractions", materialName: "SVT", materialSlug: "svt" }
      expect(await read(client)).toMatchObject({
        completedCount: 2,
        results: [
          { ...row, scorePercent: 75, completedOn: "2026-03-12", medal: "silver" },
          { ...row, scorePercent: 0, completedOn: "2026-03-08", medal: null },
        ],
      })
      expect(Object.keys((await read(client)).results[0] ?? {})).toEqual([...Object.keys(row), "scorePercent", "completedOn", "medal"])
    }),
  )

  it(
    "UDR-0103 : après un changement de classe, l'actuelle puis l'ancienne avec sa période ; une classe archivée non quittée n'est pas l'actuelle",
    inRollback(async () => {
      const school = await create("schools", { name: "Lycée Moderne de Bouaké" })
      const level = await createLevel("3ème")
      const old = { school_id: school.id, level_id: level.id, name: "3ème 4", school_year: "2025-2026", status: "archived" }
      const [left, archived] = [await createClassroom(old), await createClassroom({ ...old, name: "3ème 5" })]
      const next = await createClassroom({ school_id: school.id, level_id: level.id, name: "2nde C", school_year: "2026-2027" })
      const aya = await create("users", { role: "student" })
      const joined = (classroom: { id: number }, primary: boolean, from: string, to: string | null = null) =>
        create("classroom_students", {
          classroom_id: classroom.id,
          student_id: aya.id,
          primary,
          joined_at: new Date(from),
          left_at: to && new Date(to),
        })
      await joined(left, true, "2025-09-15T08:00:00Z", "2026-10-12T08:00:00Z")
      await joined(next, true, "2026-10-12T08:00:00Z")
      const common = { levelName: "3ème", schoolName: "Lycée Moderne de Bouaké" }
      const client = await clientFor(aya)
      expect((await read(client)).classrooms).toEqual([
        { ...common, name: "2nde C", schoolYear: "2026-2027", joinedOn: "2026-10-12", leftOn: null, isCurrent: true },
        { ...common, name: "3ème 4", schoolYear: "2025-2026", joinedOn: "2025-09-15", leftOn: "2026-10-12", isCurrent: false },
      ])

      const koffi = await create("users", { role: "student" })
      await create("classroom_students", { classroom_id: archived.id, student_id: koffi.id, primary: true })
      expect((await read(await clientFor(koffi))).classrooms).toMatchObject([{ name: "3ème 5", leftOn: null, isCurrent: false }])
    }),
  )

  it(
    "CA-2 : le vrai total, même quand la liste est coupée",
    inRollback(async () => {
      const { client, exercise, completed } = await ayaInClass()
      const row = await exercise("Fractions")
      for (let count = 0; count < 3; count += 1) await completed(row, 80)
      const { call } = StudentArchiveQuery.prototype
      const capped = new StudentArchiveQuery({ resultsLimit: 2 })
      vi.spyOn(StudentArchiveQuery.prototype, "call").mockImplementation((input) => call.call(capped, input))
      const { completedCount, results } = await read(client)
      expect([completedCount, results.length]).toEqual([3, 2])
    }),
  )
})
