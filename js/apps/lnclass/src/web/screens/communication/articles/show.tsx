import type { ArticleGoneModel, ArticleModel } from "#contracts/communication/articles.ts"
import texts from "#i18n/generated/communication/articles.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Application } from "#web/layouts/application.tsx"
import { useBackHref } from "../../catalog/courses/use-back-href.ts"
import { ActionTextContent } from "../../layouts/action-text/contents/content.tsx"
import { ArticleStatusBadge } from "../article-status-helper.tsx"
import { articleDate, articleImageSrc, BLOG_PATH } from "../articles-helper.ts"
import { ArticleGone } from "./gone.tsx"
import { ArticlesHead, Unlisted } from "./head.tsx"
import { BlogPage, Masthead } from "./masthead.tsx"

const t = scope(texts, "communication.articles.show")

/** L'adresse d'un article : sa page, ou « Cet article n'est plus disponible » s'il a été retiré. */
export const ArticleScreen = ({ model }: { model: ArticleModel | ArticleGoneModel }) =>
  "failed" in model ? <ArticleGone /> : <Article article={model} />

/** `communication/articles/show` : un article publié ; un brouillon ou une archive en aperçu pour l'équipe. */
function Article({ article }: { article: ArticleModel }) {
  const { title, excerpt, status, publishedOn, authorName, cover, body, canonical } = article
  const back = { label: t(".back"), href: useBackHref(BLOG_PATH, BLOG_PATH) }
  return (
    <Application title={title}>
      {status === "published" ? (
        <ArticlesHead title={title} description={excerpt} canonical={canonical} image={cover} publishedOn={publishedOn} />
      ) : (
        <Unlisted />
      )}
      <BlogPage>
        {status !== "published" && (
          <p id="article_status_banner" className="mb-6 flex flex-wrap items-center gap-2 rounded-ln bg-mist px-4 py-3 text-sm text-ink">
            <ArticleStatusBadge status={status} />
            {t(`.status.${status}_hint`)}
          </p>
        )}
        <Masthead back={back} />
        <article aria-labelledby="article_title">
          <header className="mb-6">
            <h1 id="article_title" className="font-display text-3xl leading-tight font-medium text-balance break-words hyphens-auto">
              {title}
            </h1>
            <p id="article_byline" className="mt-3 text-sm text-mute">
              {authorName ?? t(".team_signature")}
              {publishedOn && (
                <>
                  {" "}
                  <span aria-hidden="true">·</span>{" "}
                  <time dateTime={publishedOn}>{t(".published_on", { date: articleDate(publishedOn) })}</time>
                </>
              )}
            </p>
          </header>
          {cover && (
            <figure className="mb-8">
              <img
                src={articleImageSrc(cover.publicId)}
                alt={cover.alt ?? undefined}
                width={cover.width}
                height={cover.height}
                loading="eager"
                fetchPriority="high"
                decoding="async"
                className="h-auto w-full rounded-card bg-mist"
              />
            </figure>
          )}
          <div id="article_body" className="break-words">
            {body !== null && <ActionTextContent html={body} />}
          </div>
        </article>
        <nav id="article_next" aria-label={t(".next_label")} className="mt-10 flex flex-col gap-3 border-t border-line pt-6 sm:flex-row">
          <Button href="/" full className="sm:w-auto">
            {t(".discover")}
          </Button>
          <Button href={BLOG_PATH} variant="secondary" full className="sm:w-auto">
            {t(".all_articles")}
          </Button>
        </nav>
      </BlogPage>
    </Application>
  )
}
