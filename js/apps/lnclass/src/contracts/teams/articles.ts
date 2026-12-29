import { z } from "zod"
import type { ArticleStatus } from "../communication/articles.ts"
import { sentText } from "./some-field.ts"

/** Dates ISO. authorName : le nom réel, quelle que soit la signature. */
export type TeamArticleRow = {
  publicId: string
  slug: string
  title: string
  status: ArticleStatus
  signature: string
  authorName: string
  publishedAt: string | null
  archivedAt: string | null
  updatedAt: string
  readsCount: number
}
/** GET /teams/blog?page= */
export type TeamArticlesModel = { rows: TeamArticleRow[]; totalCount: number; page: number; pages: number }

/** Une image du texte et son texte de remplacement ; sgid : ce qui la désigne dans le texte de l'éditeur. */
export type ArticleFormImage = { publicId: string; sgid: string; url: string; alt: string | null }
/** GET /teams/blog/new : rien à lire ; l'auteur est le membre connecté. */
export type NewArticleModel = Record<string, never>
/** GET /teams/blog/:public_id/edit ; form.body est au format de Trix. */
export type EditArticleModel = {
  article: { publicId: string; slug: string; status: ArticleStatus; authorName: string }
  form: { title: string; excerpt: string; body: string; signature: string; cover_public_id: string; cover_alt: string }
  coverUrl: string | null
  images: ArticleFormImage[]
}
/** PATCH …/publish refusé : l'article reste dans son état, et la modale s'ouvre sur ce qui manque. */
export type RefusedPublicationModel = EditArticleModel & { errors: Record<string, string[]>; refresh: true }

/** POST et PATCH ; un corps vide est mal formé (params.expect). image_alts : public_id → texte de remplacement. */
export const ArticleBody = z
  .object({
    title: sentText,
    excerpt: sentText,
    body: sentText,
    signature: sentText,
    cover_public_id: sentText,
    cover_alt: sentText,
    image_alts: z.record(z.string(), z.string()).optional().catch(undefined),
  })
  .refine((body) => Object.values(body).some((value) => value !== undefined))
