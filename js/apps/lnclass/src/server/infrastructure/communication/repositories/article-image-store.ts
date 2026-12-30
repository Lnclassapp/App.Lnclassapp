import { db, transaction } from "@lnclass/db"
import type { ArticleImageStorePort, ImageState, StoredImage } from "@lnclass/domain/communication/ports/article-image-store-port"
import { newPublicId } from "@lnclass/domain/shared/public-id"
import { FileNotFoundError, fileStore, type Slot } from "#server/infrastructure/shared/file-store.ts"
import { attachableSgid } from "#server/infrastructure/shared/global-id.ts"

export const ARTICLE_IMAGE = "Orm::ArticleImage"
const EXTENSIONS: Readonly<Record<string, string>> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" }

const slot = (id: number): Slot => ({ recordType: ARTICLE_IMAGE, recordId: id, name: "file" })

/** La ligne et son fichier ; le fichier part du bucket après la validation. */
export const destroyArticleImage = (id: number): Promise<void> =>
  transaction(async () => {
    await fileStore.detach(slot(id))
    await db().deleteFrom("article_images").where("id", "=", id).execute()
  })

/** Images d'article : lignes article_images et fichiers sur le service de fichiers. */
export class ArticleImageStore implements ArticleImageStorePort {
  /** Le domaine a déjà lu le format dans les octets : pas d'identification, et le fichier naît analysé. */
  async store({
    data,
    contentType,
    width,
    height,
  }: {
    data: Uint8Array
    contentType: string
    width: number
    height: number
  }): Promise<StoredImage> {
    const extension = EXTENSIONS[contentType]
    if (!extension) throw new Error(`format d'image inconnu : ${contentType}`)
    const at = new Date()
    const { id, publicId } = await transaction(async () => {
      const image = await db()
        .insertInto("article_images")
        .values({
          public_id: newPublicId(),
          content_type: contentType,
          byte_size: data.byteLength,
          width,
          height,
          created_at: at,
          updated_at: at,
        })
        .returning(["id", "public_id as publicId"])
        .executeTakeFirstOrThrow()
      await fileStore.attach({ ...slot(image.id), data, filename: `image.${extension}`, contentType, metadata: { analyzed: true } })
      return image
    })
    return { publicId, sgid: attachableSgid({ model: ARTICLE_IMAGE, id }), width, height }
  }

  async find({ publicId }: { publicId: string }): Promise<ImageState | null> {
    const image = await db()
      .selectFrom("article_images")
      .leftJoin("articles", "articles.id", "article_images.article_id")
      .where("article_images.public_id", "=", publicId)
      .select(["article_images.content_type", "articles.status"])
      .executeTakeFirst()
    return image ? { contentType: image.content_type, articleStatus: image.status as ImageState["articleStatus"] } : null
  }

  async download({ publicId }: { publicId: string }): Promise<Uint8Array | null> {
    const image = await db().selectFrom("article_images").select("id").where("public_id", "=", publicId).executeTakeFirst()
    if (!image) return null
    try {
      return (await fileStore.read(slot(image.id)))?.data ?? null
    } catch (error) {
      // La ligne existe, pas son fichier (bucket vidé) : la route répond 404 et le journalise, comme pour une image inconnue.
      if (error instanceof FileNotFoundError) return null
      throw error
    }
  }

  /** Une couverture n'est jamais purgée, même détachée. */
  async purgeOrphans({ before }: { before: Date }): Promise<number> {
    const orphans = await db()
      .selectFrom("article_images")
      .select("id")
      .where("article_id", "is", null)
      .where("created_at", "<", before)
      .where("id", "not in", (query) =>
        query
          .selectFrom("articles")
          .select("cover_image_id")
          .where("cover_image_id", "is not", null)
          .$narrowType<{ cover_image_id: number }>(),
      )
      .orderBy("id")
      .execute()
    for (const { id } of orphans) await destroyArticleImage(id)
    return orphans.length
  }
}
