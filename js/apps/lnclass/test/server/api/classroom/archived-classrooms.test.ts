import { db } from "@lnclass/db"
import { create, inRollback } from "@lnclass/db/testing"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"
import assignmentFollowUps from "#server/api/classroom/assignment-follow-ups.routes.ts"
import assignments from "#server/api/classroom/assignments.routes.ts"
import classroomCourses from "#server/api/classroom/classroom-courses.routes.ts"
import sessionDays from "#server/api/classroom/session-days.routes.ts"
import teacherHomes from "#server/api/classroom/teacher-homes.routes.ts"
import { clientFor, testApp, withDatabase } from "../../../support/index.ts"
import { assigned, assignTo, clock, studentOf, teaching } from "./assigning-support.ts"

withDatabase()
beforeAll(() => testApp([assignmentFollowUps, assignments, classroomCourses, sessionDays, teacherHomes]))
beforeEach(() => clock())
afterEach(() => {
  vi.useRealTimers()
})

/** ADR-0088 : l'archivage ne touche ni les adhésions ni les assignations ; ce sont les lectures qui cachent la classe. */
it(
  "une classe archivée n'a plus de page ni de devoir et refuse l'assignation ; restaurée, elle revient à l'identique",
  inRollback(async () => {
    const { classroom, course, teacher, newExercise } = await teaching("Tle D 1")
    const [given, other] = [await newExercise("Méiose, les étapes"), await newExercise("Mitose")]
    const { public_id } = await assignTo(classroom, given, { due_on: "2026-10-07", assigned_at: new Date("2026-10-04T10:00:00Z") })
    await studentOf(classroom, "Aya", "Kouassi")
    const [client, team] = [await clientFor(teacher), await clientFor(await create("users", { role: "team" }))]
    const base = `/api/classrooms/${classroom.public_id}`
    const pages = [`${base}/courses/${course.slug}`, `${base}/assignments/${public_id}`]
    const own = [...pages, `${base}/session_days/edit`, `${base}/assignments/new?assignable_key=${other.public_id}`]
    const read = async () => {
      const statuses = new Set<number>()
      for (const path of own) statuses.add((await client.get(path)).status)
      for (const path of pages) statuses.add((await team.get(path)).status)
      const home = (await client.get("/api/teachers")).text
      return { statuses: [...statuses], home: ["Tle D 1", "Méiose, les étapes"].map((text) => home.includes(text)) }
    }
    const archive = (archived_at: Date | null) =>
      db()
        .updateTable("classrooms")
        .set({ status: archived_at ? "archived" : "active", archived_at })
        .where("id", "=", classroom.id)
        .execute()
    const readable = { statuses: [200], home: [true, true] }

    expect(await read()).toEqual(readable)
    await archive(new Date())
    expect(await read()).toEqual({ statuses: [404], home: [false, false] })
    const refusal = await client.post(`${base}/assignments`, { assignable_type: "Exercise", assignable_key: other.public_id })
    expect(refusal.status).toBeGreaterThanOrEqual(400)
    expect(await assigned()).toHaveLength(1)
    await archive(null)
    expect(await read()).toEqual(readable)
  }),
)
