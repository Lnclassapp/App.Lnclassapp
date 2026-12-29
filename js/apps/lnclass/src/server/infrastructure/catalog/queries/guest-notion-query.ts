import { db } from "@lnclass/db"

export type GuestNotion = { courseSlug: string; notionSlug: string }

/** L'adresse de la notion d'une campagne ; null si la notion ou sa leçon n'est plus publiée. */
export class GuestNotionQuery {
  async call({ essentialId }: { essentialId: number | null }): Promise<GuestNotion | null> {
    if (essentialId === null) return null
    const row = await db()
      .selectFrom("essentials")
      .innerJoin("courses", "courses.id", "essentials.course_id")
      .where("essentials.id", "=", essentialId)
      .where("essentials.status", "=", "published")
      .where("courses.status", "=", "published")
      .select(["courses.slug as courseSlug", "essentials.slug as notionSlug"])
      .executeTakeFirst()
    return row ?? null
  }
}
