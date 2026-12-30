import { l } from "#i18n/index.ts"

export const BLOG_PATH = "/blog"
export const articlePath = (slug: string): string => `${BLOG_PATH}/${slug}`
/** Seul chemin d'une image d'article, couverture comprise : elle est servie par Lnclass (BL-14). */
export const articleImageSrc = (publicId: string): string => `${BLOG_PATH}/images/${publicId}`
/** « 5 octobre 2026 ». */
export const articleDate = (date: string): string => l(date, "article_published")
