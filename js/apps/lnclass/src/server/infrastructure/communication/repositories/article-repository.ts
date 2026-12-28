import { type ArticleImagesTable, type ArticlesTable, db, isUniqueViolation, sql, transaction } from "@lnclass/db"
import type { ArticleInput } from "@lnclass/domain/communication/dtos/article-input"
import { Article } from "@lnclass/domain/communication/entities/article"
import { ArticleImage } from "@lnclass/domain/communication/entities/article-image"
import type { ArticleRepositoryPort } from "@lnclass/domain/communication/ports/article-repository-port"
import { isBlank, NaturalKey } from "@lnclass/domain/shared/natural-key"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { failure, type Result, success } from "@lnclass/domain/shared/result"
import type { Selectable } from "kysely"
import { keys } from "#server/config.ts"
import { RichTextSanitizer } from "#server/infrastructure/shared/rich-text-sanitizer.ts"
import { attachmentsOf, canonicalHtml } from "./article-html.ts"
import { ARTICLE_IMAGE, destroyArticleImage } from "./article-image-store.ts"

type Row = Selectable<ArticlesTable>
type ImageRow = Selectable<ArticleImagesTable>
type Saved = Pick<Row, "id">

const FOREIGN_IMAGE_MODEL = "Orm::QuestionImage"
const SLUG_INDEX = "index_articles_on_slug"
const BODY = { record_type: "Orm::Article", name: "body" } as const
/** Les états de départ admis (cycle des contenus). */
const DEPARTURES = { published: ["draft", "archived"], archived: ["published"] } as const

/**
 * Deux collisions de slug concurrentes de suite, ou une image prise entre-temps par un autre article. Levée dans la transaction,
 * rattrapée hors d'elle : rien n'est écrit, et le geste se refait.
 */
class WriteFailed extends Error {}

/** Article, son texte riche et ses images ↔ tables ; slug figé, lectures comptées. */
export class ArticleRepository implements ArticleRepositoryPort {
  async findByPublicId({ publicId }: { publicId: string }): Promise<Article | null> {
    const row = await db().selectFrom("articles").selectAll().where("public_id", "=", publicId).executeTakeFirst()
    return row ? toEntity(row) : null
  }

  create({ dto, authorId, at }: { dto: ArticleInput; authorId: number; at: Date }): Promise<Result<Article>> {
    return save(null, dto, at, (coverId) => insert(dto, coverId, authorId, at))
  }

  /** Le slug est figé : il n'est jamais réécrit. */
  async update({ id, dto, at }: { id: number; dto: ArticleInput; at: Date }): Promise<Result<Article>> {
    await db().selectFrom("articles").select("id").where("id", "=", id).executeTakeFirstOrThrow()
    return save(id, dto, at, async (coverId) => {
      await db()
        .updateTable("articles")
        .set({ ...columns(dto, coverId), updated_at: at })
        .where("id", "=", id)
        .execute()
      return { id }
    })
  }

  /**
   * La première publication pose published_at, une remise en ligne le garde (BL-11) ; l'archivage pose archived_at. Seulement
   * depuis un état de départ admis : un geste concurrent qui l'a déjà fait laisse 0 ligne, et false.
   */
  async transition({ id, to, at }: { id: number; to: "published" | "archived"; at: Date }): Promise<boolean> {
    if (!Object.hasOwn(DEPARTURES, to)) throw new Error(`transition impossible vers ${to}`)
    const { numUpdatedRows } = await db()
      .updateTable("articles")
      .set(({ fn, val }) =>
        to === "published"
          ? { status: to, published_at: fn.coalesce("published_at", val(at)), archived_at: null, updated_at: at }
          : { status: to, archived_at: at, updated_at: at },
      )
      .where("id", "=", id)
      .where("status", "in", DEPARTURES[to])
      .executeTakeFirst()
    return numUpdatedRows === 1n
  }

  /** Une requête, sans transaction ni verrou ; updated_at intact, donc le lastmod du plan du site aussi (ADR-0074 §4.7). */
  async incrementReads({ articleId }: { articleId: number }): Promise<boolean> {
    const { numUpdatedRows } = await db()
      .updateTable("articles")
      .set({ reads_count: sql`reads_count + 1` })
      .where("id", "=", articleId)
      .where("status", "=", "published")
      .executeTakeFirst()
    return numUpdatedRows === 1n
  }
}

/**
 * Le texte est canonisé (figures de Trix → pièces jointes) et refusé s'il cite un sgid illisible. Puis, dans une transaction, il
 * est assaini avec les seules images admises, l'article écrit, la couverture et les images citées rattachées, celles qu'il ne
 * cite plus supprimées (fichier purgé après la validation).
 */
async function save(
  id: number | null,
  dto: ArticleInput,
  at: Date,
  write: (coverId: number | null) => Promise<Saved>,
): Promise<Result<Article>> {
  const canonical = canonicalHtml(dto.body)
  // Assainir retirerait une pièce jointe illisible (sgid altéré ou signé par une autre clé), ou l'image d'une question, sans rien
  // dire, et l'image qu'elle désignait serait détruite comme n'étant plus citée : le texte est refusé, rien n'est écrit.
  if (attachmentsOf(canonical).some(({ sgid, gid }) => (gid ? gid.model === FOREIGN_IMAGE_MODEL : !isBlank(sgid))))
    return failure("invalid", { body: ["image_unreadable"] })

  const cover =
    dto.coverPublicId === null ? null : await admissible(id).select("id").where("public_id", "=", dto.coverPublicId).executeTakeFirst()
  if (cover === undefined) return failure("invalid", { cover_public_id: ["invalid"] })

  try {
    // requiresNew : dans la transaction du use case, un échec rattrapé ici n'annule que ce point de sauvegarde.
    const row = await transaction(
      async () => {
        const previous = id === null ? [] : await db().selectFrom("article_images").select("id").where("article_id", "=", id).execute()
        const body = await sanitizedBody(canonical, id)
        const article = await write(cover?.id ?? null)
        await writeBody(article.id, body)
        const cited = citedIds(body)
        const kept = [...new Set(cover ? [...cited, cover.id] : cited)]
        await attach(article.id, cited, kept, dto.imageAlts, at)
        for (const image of previous) if (!kept.includes(image.id)) await destroyArticleImage(image.id)
        return db().selectFrom("articles").selectAll().where("id", "=", article.id).executeTakeFirstOrThrow()
      },
      { requiresNew: true },
    )
    return success(await toEntity(row))
  } catch (error) {
    if (error instanceof WriteFailed) return failure("conflict", { base: ["write_failed"] })
    throw error
  }
}

const columns = (dto: ArticleInput, coverId: number | null) => ({
  title: dto.title,
  excerpt: dto.excerpt,
  signature: dto.signature,
  cover_image_id: coverId,
  cover_alt: dto.coverAlt,
})

/**
 * ADR-0029 : deux créations simultanées peuvent lire le même slug libre ; l'index unique refuse la seconde, dont le slug est
 * recalculé une fois ; une seconde collision rend conflict, jamais un 500. Toute autre violation (public_id) remonte telle quelle.
 */
async function insert(dto: ArticleInput, coverId: number | null, authorId: number, at: Date, retried = false): Promise<Saved> {
  const values = {
    ...columns(dto, coverId),
    public_id: newPublicId(),
    slug: await freeSlug(dto.title),
    author_id: authorId,
    created_at: at,
    updated_at: at,
  }
  try {
    return await transaction(() => db().insertInto("articles").values(values).returning("id").executeTakeFirstOrThrow(), {
      requiresNew: true,
    })
  } catch (error) {
    if (!(isUniqueViolation(error) && error.constraint === SLUG_INDEX)) throw error
    if (retried) throw new WriteFailed()
    return insert(dto, coverId, authorId, at, true)
  }
}

/** String#parameterize ; un titre sans lettre latine donne « article ». */
async function freeSlug(title: string): Promise<string> {
  const base =
    NaturalKey.normalize(title)
      .replace(/[^a-z0-9\-_]+/g, "-")
      .replace(/-{2,}/g, "-")
      .replace(/^-|-$/g, "") || "article"
  let candidate = base
  for (let suffix = 2; await slugExists(candidate); suffix++) candidate = `${base}-${suffix}`
  return candidate
}
const slugExists = async (slug: string): Promise<boolean> =>
  (await db().selectFrom("articles").select("id").where("slug", "=", slug).executeTakeFirst()) !== undefined

/** Les images de l'article, et celles qui ne sont encore à personne. */
const admissible = (id: number | null) =>
  db()
    .selectFrom("article_images")
    .where(({ eb, or }) => or([eb("article_id", "is", null), ...(id === null ? [] : [eb("article_id", "=", id)])]))

async function sanitizedBody(canonical: string, id: number | null): Promise<string> {
  const cited = citedIds(canonical)
  const admitted = cited.length === 0 ? [] : await admissible(id).select("id").where("id", "in", cited).execute()
  const imageIds = new Set(admitted.map((image) => image.id))
  return canonicalHtml(RichTextSanitizer.call(canonical, { imageIds, signedGlobalIdKey: keys().generateKey("signed_global_ids") }))
}

/** Le texte enregistré ne touche pas l'article : updated_at reste l'heure du geste. */
async function writeBody(articleId: number, body: string): Promise<void> {
  const now = new Date()
  const written = await richText(articleId)
  if (!written)
    await db()
      .insertInto("action_text_rich_texts")
      .values({ ...BODY, record_id: articleId, body, created_at: now, updated_at: now })
      .execute()
  else if (written.body !== body)
    await db().updateTable("action_text_rich_texts").set({ body, updated_at: now }).where("id", "=", written.id).execute()
}
const richText = (articleId: number) =>
  db()
    .selectFrom("action_text_rich_texts")
    .select(["id", "body"])
    .where("record_type", "=", BODY.record_type)
    .where("record_id", "=", articleId)
    .where("name", "=", BODY.name)
    .executeTakeFirst()

/** Les images que cite le texte, dans son ordre, lues dans les sgid sans requête. */
const citedIds = (html: string): number[] => [
  ...new Set(attachmentsOf(html).flatMap(({ gid }) => (gid?.model === ARTICLE_IMAGE ? [gid.id] : []))),
]

/**
 * Les images sont prises en une requête, seulement si elles sont encore à personne ou à cet article : un article concurrent qui en
 * a pris une depuis leur lecture annule tout. Un texte de remplacement absent de la saisie garde sa valeur ; vidé, il s'efface.
 */
async function attach(
  articleId: number,
  cited: number[],
  kept: number[],
  alts: ReadonlyMap<string, string | null>,
  at: Date,
): Promise<void> {
  if (kept.length === 0) return
  const taken = await db()
    .updateTable("article_images")
    .set({ article_id: articleId, updated_at: at })
    .where(({ eb, or }) => or([eb("article_id", "is", null), eb("article_id", "=", articleId)]))
    .where("id", "in", kept)
    .returning(["id", "public_id"])
    .execute()
  if (taken.length !== kept.length) throw new WriteFailed()
  for (const { id, public_id } of taken) {
    const alt = alts.get(public_id)
    if (alt !== undefined && cited.includes(id)) await db().updateTable("article_images").set({ alt }).where("id", "=", id).execute()
  }
}

async function toEntity(row: Row): Promise<Article> {
  const body = canonicalHtml((await richText(row.id))?.body ?? "")
  const cited = citedIds(body)
  const wanted = row.cover_image_id === null ? cited : [...cited, row.cover_image_id]
  const images = wanted.length === 0 ? [] : await db().selectFrom("article_images").selectAll().where("id", "in", wanted).execute()
  const byId = new Map(images.map((image) => [image.id, image]))
  const cover = row.cover_image_id === null ? undefined : byId.get(row.cover_image_id)
  return new Article({
    id: row.id,
    publicId: row.public_id,
    slug: row.slug,
    title: row.title,
    excerpt: row.excerpt,
    body,
    signature: row.signature,
    status: row.status as Article["status"],
    authorId: row.author_id,
    coverAlt: row.cover_alt,
    cover: cover ? toImage(cover) : null,
    images: cited.flatMap((id) => {
      const image = byId.get(id)
      return image?.article_id === row.id ? [toImage(image)] : []
    }),
    publishedAt: row.published_at,
    archivedAt: row.archived_at,
    readsCount: row.reads_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  })
}

const toImage = (image: ImageRow): ArticleImage =>
  new ArticleImage({
    publicId: image.public_id,
    id: image.id,
    articleId: image.article_id,
    alt: image.alt,
    contentType: image.content_type,
    byteSize: image.byte_size,
    width: image.width,
    height: image.height,
  })
