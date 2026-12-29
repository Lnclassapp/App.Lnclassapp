import { ArticleImage } from "@lnclass/domain/communication/entities/article-image"
import texts from "#i18n/generated/teams/articles.ts"
import { scope } from "#i18n/index.ts"
import type { EditorImages } from "#web/components/rich-text-editor.tsx"

const t = scope(texts, "teams.articles.form")

/** « 1 Mo », écrit comme par Rails, avec une espace ordinaire. */
export const MAX_IMAGE_WEIGHT = new Intl.NumberFormat("fr", { style: "unit", unit: "megabyte" })
  .format(ArticleImage.MAX_MEGABYTES)
  .replace(/\s/gu, " ")

const CAPS: Readonly<Record<string, string>> = { max_bytes: MAX_IMAGE_WEIGHT, max_count: String(ArticleImage.MAX_PER_ARTICLE) }
/** Les plafonds sont écrits d'avance ; %{name}, %{reason} et %{number} le sont au moment du message (UDR-0067 §3.4.3). */
export const imageMessages = Object.fromEntries(
  Object.entries(t.raw(".image_messages")).map(([key, text]) => [
    key,
    text.replace(/%\{(max_bytes|max_count)\}/g, (token, cap: string) => CAPS[cap] ?? token),
  ]),
) as Record<keyof typeof texts.teams.articles.form.image_messages, string>

/** Les images de l'éditeur et la couverture partent par la même adresse ; `publicId` : l'article déjà enregistré. */
export const articleImages = (publicId: string | null): EditorImages => ({
  uploadUrl: `/teams/blog/images${publicId ? `?article=${encodeURIComponent(publicId)}` : ""}`,
  accept: ArticleImage.CONTENT_TYPES,
  maxSide: ArticleImage.MAX_SIDE,
  maxBytes: ArticleImage.MAX_BYTES,
  maxCount: ArticleImage.MAX_PER_ARTICLE,
  button: t(".insert_image"),
  messages: imageMessages,
})
