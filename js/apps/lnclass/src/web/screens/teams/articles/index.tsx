import { useState } from "react"
import type { RefusedPublicationModel, TeamArticlesModel } from "#contracts/teams/articles.ts"
import texts from "#i18n/generated/teams/articles.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { InfoTip } from "#web/components/info-tip.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Pagination } from "#web/components/pagination.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { TEAM_BLOG_PATH } from "../../communication/article-status-helper.tsx"
import { ArticleRow } from "./article-row.tsx"
import { EditArticleModal } from "./edit-modal.tsx"

const t = scope(texts, "teams.articles.index")
const COLUMNS = ["article", "status", "date"] as const

const NewArticle = ({ id }: { id?: string }) => (
  <Button href={`${TEAM_BLOG_PATH}/new`} icon="plus" modal id={id}>
    {t(".new_article")}
  </Button>
)

/** `teams/articles/index` : tous les articles, du plus récemment modifié au plus ancien. */
export function TeamArticles({ model: { rows, totalCount, page, pages } }: { model: TeamArticlesModel }) {
  const [refused, setRefused] = useState<RefusedPublicationModel | null>(null)
  return (
    <Shell title={t(".page_title")}>
      <PageHeader title={t(".title")} subtitle={t(".subtitle")} back={{ label: t(".back"), href: "/teams" }}>
        <NewArticle id="teams_articles_new" />
      </PageHeader>

      <p id="teams_articles_total" className="mb-3 text-sm text-mute" aria-live="polite">
        {t(".total", { count: totalCount })}
      </p>
      {rows.length > 0 ? (
        // relative : les libellés sr-only de la dernière colonne restent dans le défilement du tableau, pas dans celui de la page.
        <div className="relative overflow-x-auto rounded-card border border-line bg-white shadow-card">
          <table className="w-full min-w-3xl text-left text-sm">
            <caption className="sr-only">{t(".caption")}</caption>
            <thead className="border-b border-line text-xs text-mute">
              <tr>
                {COLUMNS.map((column) => (
                  <th key={column} scope="col" className="px-4 py-3 font-medium">
                    {t(`.columns.${column}`)}
                  </th>
                ))}
                {/* UDR-0054 §4 : la limite du compteur est du texte visible, l'infobulle ne fait que la détailler. */}
                <th scope="col" className="px-4 py-3 font-medium">
                  {t(".columns.reads")}
                  <span className="block text-2xs font-normal">{t(".columns.reads_note")}</span>
                  <InfoTip label={t(".columns.reads")}>{t(".reads_tip")}</InfoTip>
                </th>
                <th scope="col" className="sticky-actions px-4 py-3">
                  <span className="sr-only">{t(".columns.actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody id="teams_articles_list" className="divide-y divide-line">
              {rows.map((article) => (
                <ArticleRow key={article.publicId} article={article} onRefused={setRefused} />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div id="teams_articles_empty">
          <EmptyState title={t(".empty_title")} description={t(".empty_description")} icon="newspaper">
            <NewArticle />
          </EmptyState>
        </div>
      )}
      <div className="mt-5">
        <Pagination page={page} pages={pages} />
      </div>
      {refused && <EditArticleModal model={refused} refused={refused.errors} onClose={() => setRefused(null)} />}
    </Shell>
  )
}
