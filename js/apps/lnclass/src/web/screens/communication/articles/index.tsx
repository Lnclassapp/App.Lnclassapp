import type { ArticlesModel } from "#contracts/communication/articles.ts"
import texts from "#i18n/generated/communication/articles.ts"
import { scope } from "#i18n/index.ts"
import { Pagination } from "#web/components/pagination.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Application } from "#web/layouts/application.tsx"
import { ArticleCard } from "./article-card.tsx"
import { ArticlesHead } from "./head.tsx"
import { BlogPage, Masthead } from "./masthead.tsx"

const t = scope(texts, "communication.articles.index")

/** `communication/articles/index` : les articles publiés, du plus récent au plus ancien. */
export const Articles = ({ model: { rows, page, pages, canonical } }: { model: ArticlesModel }) => (
  <Application title={page > 1 ? t(".page_title_paged", { page }) : t(".page_title")}>
    <ArticlesHead title={t(".og_title")} description={t(".description")} canonical={canonical} />
    <BlogPage>
      <Masthead back={{ label: t(".back"), href: "/" }} />
      <h1 id="blog_title" className="mb-6 font-display text-3xl leading-tight font-medium">
        {t(".title")}
      </h1>
      {rows.length > 0 ? (
        <>
          <ol id="blog_articles" className="space-y-5" aria-labelledby="blog_title">
            {rows.map((article, index) => (
              <li key={article.slug}>
                <ArticleCard article={article} eager={index === 0} />
              </li>
            ))}
          </ol>
          <div className="mt-8">
            <Pagination page={page} pages={pages} />
          </div>
        </>
      ) : (
        <div id="blog_empty">
          <EmptyState
            title={t(".empty.title")}
            description={t(".empty.description")}
            icon="newspaper"
            action={{ label: t(".empty.action"), href: "/" }}
          />
        </div>
      )}
    </BlogPage>
  </Application>
)
