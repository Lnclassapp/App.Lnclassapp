import type { ExercisePack, Home, Lesson } from "@lnclass/trial-contract"
import { Hono } from "hono"
import type { Clock, PackSigner } from "../domain/ports.ts"
import type { catalogRepository } from "../infrastructure/catalog.ts"
import { type Env, failure } from "./context.ts"

export type LessonDeps = { catalog: ReturnType<typeof catalogRepository>; signer: PackSigner; clock: Clock }

const PUBLIC_ID = "public_id{[a-z0-9-]{1,64}}"

export function lessonRoutes({ catalog, signer, clock }: LessonDeps) {
  return new Hono<Env>()
    .get("/home", async (c) => c.json<Home>({ student: c.get("student"), lessons: await catalog.lessons() }))
    .get(`/lessons/:${PUBLIC_ID}`, async (c) => {
      const lesson = await catalog.lesson(c.req.param("public_id"))
      return lesson === null ? failure(c, 404, "not_found") : c.json<Lesson>(lesson)
    })
    .get(`/exercises/:${PUBLIC_ID}/pack`, async (c) => {
      const exercise = await catalog.find(c.req.param("public_id"))
      if (exercise === null || !exercise.published) return failure(c, 404, "not_found")
      const { public_id: exercise_public_id, title, subject, questions, digest } = exercise
      const issued_at = clock()
      const pack_token = signer.sign({ student_public_id: c.get("student").public_id, exercise_public_id, digest, issued_at })
      return c.json<ExercisePack>({ exercise_public_id, title, subject, questions, digest, pack_token, issued_at: issued_at.toISOString() })
    })
}
