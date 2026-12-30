import type { RefusedPublicationModel, TeamArticleRow } from "#contracts/teams/articles.ts"
import texts from "#i18n/generated/teams/articles.ts"
import { l, numberWithDelimiter, scope } from "#i18n/index.ts"
import { Dropdown } from "#web/components/dropdown.tsx"
import { ArticleMenuItems, ArticleStatusBadge } from "../../communication/article-status-helper.tsx"

const t = scope(texts, "teams.articles.article_row")

/** Un brouillon se date de sa dernière modification, un article publié ou archivé de ce geste. */
function dated({ status, publishedAt, archivedAt, updatedAt }: TeamArticleRow): string {
  const [key, at] = {
    published: [".published_on", publishedAt] as const,
    archived: [".archived_on", archivedAt] as const,
    draft: [".updated_on", updatedAt] as const,
  }[status]
  return t(key, { date: l((at ?? updatedAt).slice(0, 10), "long") })
}

type RowProps = { article: TeamArticleRow; onRefused: (refused: RefusedPublicationModel) => void }
/** Le titre n'est pas un lien : l'aperçu est dans le menu. L'équipe lit toujours le nom réel de l'auteur (BL-18). */
export const ArticleRow = ({ article, onRefused }: RowProps) => (
  <tr id={`article_${article.publicId}`} className="align-middle">
    <td className="min-w-64 px-4 py-3">
      <span className="font-medium text-ink">{article.title}</span>
      <span className="block text-xs text-mute">
        {t(".written_by", { author: article.authorName })} · {t(article.signature === "author" ? ".signed_author" : ".signed_team")}
      </span>
    </td>
    <td className="px-4 py-3">
      <ArticleStatusBadge status={article.status} />
    </td>
    <td className="px-4 py-3 whitespace-nowrap text-mute">{dated(article)}</td>
    {/* BL-17 : un article archivé garde son compteur ; un article jamais publié n'en a pas. */}
    <td className="px-4 py-3 tabular-nums">
      {article.publishedAt ? (
        numberWithDelimiter(article.readsCount)
      ) : (
        <>
          <span aria-hidden="true">—</span>
          <span className="sr-only">{t(".never_published")}</span>
        </>
      )}
    </td>
    <td className="sticky-actions px-4 py-3">
      <div className="flex justify-end">
        <Dropdown label={t(".actions", { title: article.title })} id={`article-actions-${article.publicId}`} fixed>
          <ArticleMenuItems article={article} onRefused={onRefused} />
        </Dropdown>
      </div>
    </td>
  </tr>
)
