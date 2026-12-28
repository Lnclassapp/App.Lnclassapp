import type { Lesson, LessonCard } from "@lnclass/trial-contract"
import type { Exercise } from "../domain/ports.ts"
import type { Db } from "./database.ts"
import { packDigest } from "./pack-digest.ts"

const CARD = ["public_id", "title", "subject", "level", "minutes", "exercise_public_id"] as const

export function catalogRepository(db: Db) {
  return {
    lessons: (): Promise<LessonCard[]> => db.selectFrom("lessons").select(CARD).orderBy("position").execute(),
    async lesson(publicId: string): Promise<Lesson | null> {
      const row = await db
        .selectFrom("lessons")
        .select([...CARD, "html"])
        .where("public_id", "=", publicId)
        .executeTakeFirst()
      return row ?? null
    },
    async find(publicId: string): Promise<Exercise | null> {
      const row = await db.selectFrom("exercises").selectAll().where("public_id", "=", publicId).executeTakeFirst()
      return row === undefined ? null : { ...row, digest: packDigest(row.questions) }
    },
  }
}
