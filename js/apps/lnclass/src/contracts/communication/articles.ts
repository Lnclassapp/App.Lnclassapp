/** L'image d'un article, servie par /blog/images/:publicId ; dimensions en pixels. */
export type ArticleImageModel = { publicId: string; alt: string | null; width: number; height: number }
/** publishedOn : « AAAA-MM-JJ ». */
export type ArticleCardModel = {
  slug: string
  title: string
  excerpt: string | null
  publishedOn: string
  cover: ArticleImageModel | null
}
/** GET /blog?page= ; canonical : l'adresse absolue de cette page, sur l'hôte canonique. */
export type ArticlesModel = { rows: ArticleCardModel[]; page: number; pages: number; canonical: string }

export type ArticleStatus = "draft" | "published" | "archived"
/** GET /blog/:slug ; authorName : null pour « L'équipe Lnclass ». body : HTML déjà nettoyé, images comprises. */
export type ArticleModel = {
  slug: string
  title: string
  excerpt: string | null
  status: ArticleStatus
  publishedOn: string | null
  authorName: string | null
  cover: ArticleImageModel | null
  body: string | null
  canonical: string
}
/** 410 : l'article a été retiré du blog. */
export type ArticleGoneModel = { failed: true }
