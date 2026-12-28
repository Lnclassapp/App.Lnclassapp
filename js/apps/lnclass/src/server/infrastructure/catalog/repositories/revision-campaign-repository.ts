import { db, isUniqueViolation, sql, transaction } from "@lnclass/db"
import { RevisionCampaign, type RevisionCampaignStatus } from "@lnclass/domain/catalog/entities/revision-campaign"
import type { RevisionCampaignRepositoryPort } from "@lnclass/domain/catalog/ports/revision-campaign-repository-port"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { failure, type Result, success } from "@lnclass/domain/shared/result"

const PATH_INDEX = "index_revision_campaigns_on_short_path"

export class RevisionCampaignRepository implements RevisionCampaignRepositoryPort {
  find({ publicId }: { publicId: string }): Promise<RevisionCampaign | null> {
    return findBy("public_id", publicId)
  }

  findByShortPath({ shortPath }: { shortPath: string }): Promise<RevisionCampaign | null> {
    return findBy("short_path", shortPath)
  }

  async autoShortPaths(): Promise<string[]> {
    const rows = await db().selectFrom("revision_campaigns").select("short_path").where(sql<boolean>`short_path ~ '^r[0-9]+$'`).execute()
    return rows.map((row) => row.short_path)
  }

  async publishableNotionId({ slug }: { slug: string }): Promise<number | null> {
    const row = await db()
      .selectFrom("essentials")
      .innerJoin("courses", "courses.id", "essentials.course_id")
      .select("essentials.id")
      .where("essentials.slug", "=", slug)
      .where("essentials.status", "=", "published")
      .where("courses.status", "=", "published")
      .executeTakeFirst()
    return row?.id ?? null
  }

  create(input: {
    essentialId: number | null
    shortPath: string
    invite: string
    authorId: number
    at: Date
  }): Promise<Result<RevisionCampaign>> {
    return guardPath(async () => {
      const { id } = await db()
        .insertInto("revision_campaigns")
        .values({
          public_id: newPublicId(),
          essential_id: input.essentialId,
          short_path: input.shortPath,
          status: "draft",
          author_id: input.authorId,
          created_at: input.at,
          updated_at: input.at,
        })
        .returning("id")
        .executeTakeFirstOrThrow()
      await insertDestination({ ...input, id })
      return success(await read(id))
    })
  }

  /** Une adresse publiée une fois ne change plus : la ligne est relue sous verrou. */
  updateShortPath({ id, shortPath }: { id: number; shortPath: string }): Promise<Result<RevisionCampaign>> {
    return guardPath(async () => {
      const campaign = await locked(id)
      if (campaign.published_at) return failure("conflict", { short_path: ["published"] })
      if (campaign.short_path !== shortPath) await write(id, { short_path: shortPath })
      return success(await read(id))
    })
  }

  async changeStatus(input: { id: number; status: "active" | "closed"; publishedAt?: Date | null }): Promise<RevisionCampaign> {
    await transaction(async () => {
      const campaign = await locked(input.id)
      const publishedAt = campaign.published_at ?? input.publishedAt ?? null
      if (campaign.status !== input.status || campaign.published_at !== publishedAt)
        await write(input.id, { status: input.status, published_at: publishedAt })
    })
    return read(input.id)
  }

  async addDestination(input: { id: number; invite: string; authorId: number; at: Date }): Promise<RevisionCampaign> {
    await insertDestination(input)
    return read(input.id)
  }
}

const locked = (id: number) =>
  db()
    .selectFrom("revision_campaigns")
    .select(["short_path", "status", "published_at"])
    .where("id", "=", id)
    .forUpdate()
    .executeTakeFirstOrThrow()

const write = (id: number, values: { short_path?: string; status?: string; published_at?: Date | null }) =>
  db()
    .updateTable("revision_campaigns")
    .set({ ...values, updated_at: new Date() })
    .where("id", "=", id)
    .execute()

const insertDestination = ({ id, invite, authorId, at }: { id: number; invite: string; authorId: number; at: Date }) =>
  db()
    .insertInto("revision_campaign_destinations")
    .values({ public_id: newPublicId(), revision_campaign_id: id, url: invite, author_id: authorId, created_at: at })
    .execute()

/** Point de sauvegarde : une adresse déjà prise devient un conflit sur le champ ; toute autre unicité violée remonte. */
async function guardPath(block: () => Promise<Result<RevisionCampaign>>): Promise<Result<RevisionCampaign>> {
  try {
    return await transaction(block, { requiresNew: true })
  } catch (error) {
    if (!isUniqueViolation(error) || error.constraint !== PATH_INDEX) throw error
    return failure("conflict", { short_path: ["taken"] })
  }
}

async function read(id: number): Promise<RevisionCampaign> {
  const campaign = await findBy("id", id)
  if (!campaign) throw new Error(`campagne ${id} introuvable`)
  return campaign
}

/** Le groupe servi est le dernier ajouté. La notion peut avoir disparu avec sa leçon : la campagne reste, indisponible. */
async function findBy(column: "id" | "public_id" | "short_path", value: number | string): Promise<RevisionCampaign | null> {
  const row = await db()
    .selectFrom("revision_campaigns as campaign")
    .leftJoin("essentials", "essentials.id", "campaign.essential_id")
    .leftJoin("courses", "courses.id", "essentials.course_id")
    .leftJoin("levels", "levels.id", "courses.level_id")
    .leftJoinLateral(
      (eb) =>
        eb
          .selectFrom("revision_campaign_destinations as served")
          .select(["served.public_id", "served.url"])
          .whereRef("served.revision_campaign_id", "=", "campaign.id")
          .orderBy("served.id", "desc")
          .limit(1)
          .as("destination"),
      (join) => join.onTrue(),
    )
    .selectAll("campaign")
    .select(["essentials.name as notion_name", "essentials.status as notion_status"])
    .select(["courses.name as course_name", "courses.status as course_status", "levels.name as level_name"])
    .select(["destination.public_id as destination_id", "destination.url as destination_url"])
    .where(`campaign.${column}`, "=", value as never)
    .executeTakeFirst()
  if (!row) return null
  return new RevisionCampaign({
    id: row.id,
    publicId: row.public_id,
    shortPath: row.short_path,
    status: row.status as RevisionCampaignStatus,
    publishedAt: row.published_at,
    essentialId: row.essential_id,
    notionName: row.notion_name,
    courseName: row.course_name,
    levelName: row.level_name,
    available: row.notion_status === "published" && row.course_status === "published",
    destinationId: row.destination_id,
    destinationUrl: row.destination_url,
  })
}
