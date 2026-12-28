import { db } from "@lnclass/db"

export type RevisionCampaignsRow = {
  publicId: string
  shortPath: string
  status: string
  notionName: string | null
  courseName: string | null
  levelName: string | null
}
export type NotionGroup = { label: string; options: [name: string, slug: string][] }

/** Les campagnes de fiche invitée de l'équipe, et les notions publiées qu'on peut choisir. */
export class RevisionCampaignsQuery {
  /** Les plus récentes d'abord ; une campagne dont la notion a été supprimée garde sa ligne, sans notion. */
  call(): Promise<RevisionCampaignsRow[]> {
    return db()
      .selectFrom("revision_campaigns")
      .leftJoin("essentials", "essentials.id", "revision_campaigns.essential_id")
      .leftJoin("courses", "courses.id", "essentials.course_id")
      .leftJoin("levels", "levels.id", "courses.level_id")
      .orderBy("revision_campaigns.id", "desc")
      .select([
        "revision_campaigns.public_id as publicId",
        "revision_campaigns.short_path as shortPath",
        "revision_campaigns.status",
        "essentials.name as notionName",
        "courses.name as courseName",
        "levels.name as levelName",
      ])
      .execute()
  }

  /** Notions publiées d'une leçon publiée, groupées par leçon (« Niveau · Leçon »), dans l'ordre du programme. */
  async notionOptions(): Promise<NotionGroup[]> {
    const rows = await db()
      .selectFrom("essentials")
      .innerJoin("courses", "courses.id", "essentials.course_id")
      .innerJoin("levels", "levels.id", "courses.level_id")
      .where("essentials.status", "=", "published")
      .where("courses.status", "=", "published")
      .orderBy("levels.position")
      .orderBy("courses.name")
      .orderBy("essentials.position")
      .select(["levels.name as level", "courses.name as course", "essentials.name", "essentials.slug"])
      .execute()
    const byLesson = Map.groupBy(rows, ({ level, course }) => `${level} · ${course}`)
    return [...byLesson].map(([label, list]) => ({ label, options: list.map(({ name, slug }) => [name, slug]) }))
  }
}
