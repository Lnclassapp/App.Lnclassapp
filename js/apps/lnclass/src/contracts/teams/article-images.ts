/** POST /teams/blog/images?article=, multipart « article_image[file] » : 201. sgid : l'identifiant signé que l'éditeur écrit dans le texte. */
export type UploadedArticleImageModel = { public_id: string; sgid: string; url: string; width: number; height: number }
/** 422 : la raison, déjà rédigée. */
export type ArticleImageRefusalModel = { error: string }
