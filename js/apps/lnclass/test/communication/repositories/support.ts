import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { type ArticleImagesTable, type ArticlesTable, db, type UsersTable } from "@lnclass/db"
import { create } from "@lnclass/db/testing"
import type { Insertable, Selectable } from "kysely"
import { config } from "#server/config.ts"
import { ArticleImageStore } from "#server/infrastructure/communication/repositories/article-image-store.ts"
import { attachableSgid } from "#server/infrastructure/shared/global-id.ts"

export { hold, race, rows, testDatabase, testStorage, untilBlocked } from "../../crm/repositories/support.ts"

export const DAY = 86_400_000
export const HOUR = 3_600_000
export const shift = (at: Date, milliseconds: number): Date => new Date(at.getTime() + milliseconds)

export const teamMember = (attributes: Partial<Insertable<UsersTable>> = {}) => create("users", { role: "team", ...attributes })
export const pick = <T, K extends keyof T>(items: readonly T[], key: K): T[K][] => items.map((item) => item[key])

export const storedPath = (key: string): string => join(config().storage.root, key.slice(0, 2), key.slice(2, 4), key)
export const isStored = (key: string): boolean => existsSync(storedPath(key))

const PHOTOS = join(import.meta.dirname, "../../../../../../test/fixtures/files/photos")
export const photo = (name: string): Uint8Array => new Uint8Array(readFileSync(join(PHOTOS, name)))

export type ImageRow = Selectable<ArticleImagesTable>
const TYPES: Readonly<Record<string, string>> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" }

/** Une image rangée par ArticleImageStore (64 × 48), rattachée à aucun article sauf avis contraire. */
export async function createArticleImage({
  fixture = "photo.jpg",
  ...columns
}: {
  fixture?: string
  article_id?: number
  alt?: string
  created_at?: Date
} = {}): Promise<ImageRow> {
  const contentType = TYPES[fixture.split(".")[1] ?? ""] ?? ""
  const { publicId } = await new ArticleImageStore().store({ data: photo(fixture), contentType, width: 64, height: 48 })
  return db()
    .updateTable("article_images")
    .set({ public_id: publicId, ...columns })
    .where("public_id", "=", publicId)
    .returningAll()
    .executeTakeFirstOrThrow()
}

export async function createArticle({
  body = "<div>Le texte de l'article.</div>",
  ...columns
}: Partial<Insertable<ArticlesTable>> & { body?: string } = {}): Promise<Selectable<ArticlesTable>> {
  const article = await create("articles", { status: "published", ...columns })
  await create("action_text_rich_texts", { record_type: "Orm::Article", record_id: article.id, name: "body", body })
  if (article.cover_image_id !== null)
    await db().updateTable("article_images").set({ article_id: article.id }).where("id", "=", article.cover_image_id).execute()
  return article
}

export const sgidOf = (image: Pick<ImageRow, "id">): string => attachableSgid({ model: "Orm::ArticleImage", id: image.id })

/** Un texte tel qu'Action Text l'enregistre : un paragraphe, puis chaque image citée par son sgid. */
export const bodyWith = (images: readonly ImageRow[], text = "Le texte de l'article."): string =>
  `<div>${text}</div>${images
    .map(
      (image) =>
        `<action-text-attachment sgid="${sgidOf(image)}" content-type="${image.content_type}" width="${image.width}" height="${image.height}"></action-text-attachment>`,
    )
    .join("")}`
