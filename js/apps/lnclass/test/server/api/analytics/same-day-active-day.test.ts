import { db } from "@lnclass/db"
import { inRollback } from "@lnclass/db/testing"
import { afterEach, beforeEach, expect, it } from "vitest"
import copies from "#server/api/assessment/exercise-copies.routes.ts"
import courses from "#server/api/catalog/courses.routes.ts"
import { setQueue } from "#server/jobs/runner.ts"
import { events, testApp, withDatabase } from "../../../support/index.ts"
import { opened, pick, resultOf, right, send } from "../assessment/copies-support.ts"

withDatabase()
beforeEach(() => {
  setQueue({ enqueue: async () => true })
  return void testApp([courses, copies])
})
afterEach(() => setQueue(null))

it(
  "lire la leçon puis rendre un exercice le même jour : un seul jour actif",
  inRollback(async () => {
    const { exercise, student, client, start } = await opened({ title: "Méiose" }, 1)
    const session = await start()
    const [question] = exercise.questions
    if (!question) throw new Error("exercice sans question")
    const { slug } = await db().selectFrom("courses").where("id", "=", exercise.course_id).select("slug").executeTakeFirstOrThrow()

    expect((await client.get(`/api/courses/${slug}`)).status).toBe(200)
    expect(await events("lesson_read")).toMatchObject([{ user_id: student.id }])
    expect(await events("active_day")).toHaveLength(1)

    expect(await send(client, session, pick(session, 1, question, right(question)))).toMatchObject(resultOf(session))
    expect(await events("exercise_completed")).toMatchObject([{ user_id: student.id }])
    const [day, ...others] = await events("active_day")
    expect(others).toEqual([])
    expect(day?.dedup_key).toMatch(new RegExp(`^active:${student.id}:\\d{4}-\\d{2}-\\d{2}$`))
  }),
)
