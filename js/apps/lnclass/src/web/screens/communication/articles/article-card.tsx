import type { ArticleCardModel } from "#contracts/communication/articles.ts"
import texts from "#i18n/generated/communication/articles.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Card } from "#web/components/card.tsx"
import { articleDate, articleImageSrc, articlePath } from "../articles-helper.ts"

const t = scope(texts, "communication.articles.article_card")

type CardProps = { article: ArticleCardModel /** La première image de la page se charge tout de suite. */; eager: boolean }

export const ArticleCard = ({ article: { slug, title, excerpt, publishedOn, cover }, eager }: CardProps) => (
  <Card
    padding="none"
    id={`blog_article_${slug}`}
    className="relative overflow-hidden transition hover:border-brand/40 hover:shadow-lift active:bg-mist motion-reduce:transition-none"
  >
    {/* alt vide : le titre du lien dit déjà tout ; la description se lit sur la page de l'article. */}
    {cover && (
      <img
        src={articleImageSrc(cover.publicId)}
        alt=""
        width={cover.width}
        height={cover.height}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        className="aspect-video w-full bg-mist object-cover"
      />
    )}
    <div className="p-5">
      <h2 className="font-display text-lg leading-tight font-medium break-words hyphens-auto">
        {/* Pas de lecture au survol : elle serait comptée (BL-17). */}
        <A
          href={articlePath(slug)}
          preload={false}
          className="text-ink after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-brand"
        >
          {title}
        </A>
      </h2>
      <p className="mt-2 text-sm text-mute">{excerpt}</p>
      <p className="mt-3 text-xs text-mute">
        <time dateTime={publishedOn}>{t(".published_on", { date: articleDate(publishedOn) })}</time>
      </p>
    </div>
  </Card>
)
