import { db } from "@lnclass/db"

/** Vérifie qu'une ancienne adresse de notion existe encore : la notion publiée d'une leçon publiée, lue sous sa leçon. */
export class PublishedEssentialQuery {
  /** null : inconnue, en brouillon ou archivée, leçon non publiée, ou notion d'une autre leçon. */
  async slug({ courseSlug, essentialSlug }: { courseSlug: string; essentialSlug: string }): Promise<string | null> {
    const essential = await db()
      .selectFrom("essentials")
      .innerJoin("courses", "courses.id", "essentials.course_id")
      .where("essentials.slug", "=", essentialSlug)
      .where("essentials.status", "=", "published")
      .where("courses.slug", "=", courseSlug)
      .where("courses.status", "=", "published")
      .select("essentials.slug")
      .executeTakeFirst()
    return essential?.slug ?? null
  }
}
