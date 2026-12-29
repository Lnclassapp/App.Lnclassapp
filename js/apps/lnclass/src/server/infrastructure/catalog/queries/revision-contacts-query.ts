import { db } from "@lnclass/db"
import { addDays, type CalendarDate, startOfDay } from "@lnclass/domain/shared/calendar-date"
import { clampPage, type PageParam } from "./course-catalog-query.ts"

const PER_PAGE = 24

export type CampaignChoice = { id: number; publicId: string; shortPath: string }
export type NotionChoice = { id: number; name: string; slug: string }
export type RevisionContactRow = { phone: string; shortPath: string; createdAt: Date }

/** Les demandes de fiche imprimable, les plus récentes d'abord, et les campagnes et notions qui les filtrent. */
export class RevisionContactsQuery {
  static readonly PER_PAGE = PER_PAGE

  async choices(): Promise<{ campaigns: CampaignChoice[]; notions: NotionChoice[] }> {
    const campaigns = await db()
      .selectFrom("revision_campaigns")
      .orderBy("short_path")
      .select(["id", "public_id as publicId", "short_path as shortPath"])
      .execute()
    const notions = await db()
      .selectFrom("essentials")
      .where("id", "in", (eb) => eb.selectFrom("revision_campaigns").select("essential_id").where("essential_id", "is not", null))
      .orderBy("name")
      .select(["id", "name", "slug"])
      .execute()
    return { campaigns, notions }
  }

  /** from et to compris. */
  async page(input: {
    from: CalendarDate
    to: CalendarDate
    campaignId: number | null
    notionId: number | null
    page: PageParam
  }): Promise<{ rows: RevisionContactRow[]; page: number; pages: number }> {
    const { campaignId, notionId } = input
    const contacts = db()
      .selectFrom("revision_campaign_contacts as contact")
      .innerJoin("revision_campaigns as campaign", "campaign.id", "contact.revision_campaign_id")
      .where("contact.created_at", ">=", startOfDay(input.from))
      .where("contact.created_at", "<", startOfDay(addDays(input.to, 1)))
      .$if(campaignId !== null, (query) => query.where("campaign.id", "=", campaignId))
      .$if(notionId !== null, (query) => query.where("campaign.essential_id", "=", notionId))
    const { count } = await contacts.select((eb) => eb.fn.countAll<number>().as("count")).executeTakeFirstOrThrow()
    const { page, pages } = clampPage(input.page, count, PER_PAGE)
    const rows = await contacts
      .select(["contact.phone", "campaign.short_path as shortPath", "contact.created_at as createdAt"])
      .orderBy("contact.created_at", "desc")
      .orderBy("contact.id", "desc")
      .offset((page - 1) * PER_PAGE)
      .limit(PER_PAGE)
      .execute()
    return { rows, page, pages }
  }
}
