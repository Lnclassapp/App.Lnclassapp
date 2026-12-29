import { databaseTransaction } from "@lnclass/db"
import { ArticleInput } from "@lnclass/domain/communication/dtos/article-input"
import type { Article } from "@lnclass/domain/communication/entities/article"
import { ManageArticlesPolicy } from "@lnclass/domain/communication/policies/manage-articles-policy"
import { ArchiveArticle } from "@lnclass/domain/communication/use-cases/archive-article"
import { CreateArticle } from "@lnclass/domain/communication/use-cases/create-article"
import { PublishArticle } from "@lnclass/domain/communication/use-cases/publish-article"
import { UpdateArticle } from "@lnclass/domain/communication/use-cases/update-article"
import { systemClock } from "@lnclass/domain/shared/clock"
import type { Result } from "@lnclass/domain/shared/result"
import type { ArticleStatus } from "#contracts/communication/articles.ts"
import {
  ArticleBody,
  type EditArticleModel,
  type NewArticleModel,
  type RefusedPublicationModel,
  type TeamArticlesModel,
} from "#contracts/teams/articles.ts"
import { t } from "#i18n/server.ts"
import { trixHtml } from "#server/api/communication/article-body.ts"
import { queryParam, readJson } from "#server/http/body.ts"
import type { AppContext, Router } from "#server/http/env.ts"
import { translateErrors } from "#server/http/errors.ts"
import { team } from "#server/http/guards.ts"
import { flashOf, forbidden, notFound, sendResult } from "#server/http/responses.ts"
import { ArticleFormImagesQuery } from "#server/infrastructure/communication/queries/article-form-images-query.ts"
import { TeamArticlesQuery, type TeamArticlesQueryRow } from "#server/infrastructure/communication/queries/team-articles-query.ts"
import { ArticleRepository } from "#server/infrastructure/communication/repositories/article-repository.ts"
import { AuditLogRepository } from "#server/infrastructure/identity/repositories/audit-log-repository.ts"

const PATH = "/teams/blog"
const modelKey = ArticleInput.modelKey
const dependencies = () => ({
  articles: new ArticleRepository(),
  auditLog: new AuditLogRepository(),
  transaction: databaseTransaction,
  policy: new ManageArticlesPolicy(),
  clock: systemClock,
})
/** Le Terrain est de l'équipe : la policy du blog l'arrête, lecture comprise (BL-08). */
const manages = (c: AppContext): boolean => new ManageArticlesPolicy().call({ actor: c.var.actor }).ok
const find = (publicId: string) => new TeamArticlesQuery().find({ publicId })

export default (router: Router): void => {
  router.get(`/api${PATH}`, team(), async (c) => {
    if (!manages(c)) return forbidden(c)
    const { rows, ...page } = await new TeamArticlesQuery().call({ page: queryParam(c, "page") ?? null })
    return c.json({ ...page, rows: rows.map(toRow) } satisfies TeamArticlesModel)
  })

  router.get(`/api${PATH}/new`, team(), (c) => (manages(c) ? c.json({} satisfies NewArticleModel) : forbidden(c)))

  // La fenêtre se ferme, et la liste en dessous se relit à sa page, le brouillon en tête.
  router.post(`/api${PATH}`, team(), async (c) => {
    if (!manages(c)) return forbidden(c)
    const dto = await formInput(c, null)
    const result = await new CreateArticle(dependencies()).call({ actor: c.var.actor, dto })
    const created = ({ title }: Article) => ({ flash: flashOf({ notice: t("teams.articles.create.created", { title }) }) })
    return sendResult(c, result, created, { modelKey })
  })

  router.get(`/api${PATH}/:public_id/edit`, team(), async (c) => {
    if (!manages(c)) return forbidden(c)
    const row = await find(c.req.param("public_id"))
    return row ? c.json((await editModel(row)) satisfies EditArticleModel) : notFound(c)
  })

  router.on(["PATCH", "PUT"], `/api${PATH}/:public_id`, team(), async (c) => {
    if (!manages(c)) return forbidden(c)
    const publicId = c.req.param("public_id")
    if ((await find(publicId)) === null) return notFound(c)
    const dto = await formInput(c, publicId)
    const result = await new UpdateArticle(dependencies()).call({ actor: c.var.actor, publicId, dto })
    const saved = ({ title, isPublished }: Article) => ({
      flash: flashOf({ notice: t(isPublished ? "teams.articles.update.updated_live" : "teams.articles.update.updated", { title }) }),
    })
    return sendResult(c, result, saved, { modelKey })
  })

  // Publier ou remettre en ligne. Un article incomplet rouvre la modale de modification (UDR-0067 §3.5).
  router.patch(`/api${PATH}/:public_id/publish`, team(), async (c) => {
    if (!manages(c)) return forbidden(c)
    const publicId = c.req.param("public_id")
    const before = await find(publicId)
    const result = await new PublishArticle(dependencies()).call({ actor: c.var.actor, publicId })
    if (before && !result.ok && result.code === "invalid") {
      const errors = translateErrors([result.errors], { modelKey })
      return c.json({ ...(await editModel(before)), errors, refresh: true } satisfies RefusedPublicationModel, 422)
    }
    return transition(c, publicId, result, before?.status === "archived" ? "republished" : "published")
  })

  router.patch(`/api${PATH}/:public_id/archive`, team(), async (c) => {
    if (!manages(c)) return forbidden(c)
    const publicId = c.req.param("public_id")
    return transition(c, publicId, await new ArchiveArticle(dependencies()).call({ actor: c.var.actor, publicId }), "archived")
  })
}

/** La liste reste ouverte, à sa page : elle se relit. Déjà fait ou interdit : 422, et la ligne est relue aussi. */
async function transition(
  c: AppContext,
  publicId: string,
  result: Result<Article>,
  outcome: "published" | "republished" | "archived",
): Promise<Response> {
  if (!result.ok && result.code === "conflict") {
    const row = await find(publicId)
    if (row === null) return notFound(c)
    return c.json({ refresh: true, flash: flashOf({ alert: t("teams.articles.transition.conflict", { title: row.title }) }) }, 422)
  }
  return sendResult(c, result, ({ title }) => ({ flash: flashOf({ notice: t(`teams.articles.transition.${outcome}`, { title }) }) }))
}

const toRow = ({ status, publishedAt, archivedAt, updatedAt, ...row }: TeamArticlesQueryRow) => ({
  ...row,
  status: status as ArticleStatus,
  publishedAt: publishedAt?.toISOString() ?? null,
  archivedAt: archivedAt?.toISOString() ?? null,
  updatedAt: updatedAt.toISOString(),
})

/** La modale telle que l'article est enregistré. */
async function editModel({ publicId, slug, status, authorName }: TeamArticlesQueryRow): Promise<EditArticleModel> {
  const article = await new ArticleRepository().findByPublicId({ publicId })
  if (article === null) throw new Error("article disparu pendant sa lecture")
  const { title, excerpt, body, signature, cover, coverAlt } = article
  const query = new ArticleFormImagesQuery()
  const coverPublicId = cover?.publicId ?? null
  return {
    article: { publicId, slug, status: status as ArticleStatus, authorName },
    form: {
      title: title ?? "",
      excerpt: excerpt ?? "",
      body: await trixHtml(body ?? ""),
      signature: signature ?? "team",
      cover_public_id: coverPublicId ?? "",
      cover_alt: coverAlt ?? "",
    },
    coverUrl: await query.coverUrl({ publicId: coverPublicId, articlePublicId: publicId }),
    images: [...(await query.call({ body, articlePublicId: publicId }))],
  }
}

/** La saisie, avec les images du texte reconstruites depuis le texte envoyé et image_alts (UDR-0067 §3.0). */
async function formInput(c: AppContext, articlePublicId: string | null): Promise<ArticleInput> {
  const { title, excerpt, body, signature, ...images } = await readJson(c, ArticleBody)
  const dto = new ArticleInput({
    title: title ?? null,
    excerpt: excerpt ?? null,
    body: body ?? null,
    // Absente, la signature est celle de l'équipe ; vide, elle est refusée.
    ...(signature !== undefined && { signature }),
    coverPublicId: images.cover_public_id ?? null,
    coverAlt: images.cover_alt ?? null,
    imageAlts: images.image_alts ?? {},
  })
  dto.images = await new ArticleFormImagesQuery().call({ body: dto.body, imageAlts: Object.fromEntries(dto.imageAlts), articlePublicId })
  return dto
}
