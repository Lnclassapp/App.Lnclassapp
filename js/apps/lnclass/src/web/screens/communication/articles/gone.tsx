import texts from "#i18n/generated/communication/articles.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Application } from "#web/layouts/application.tsx"
import { BLOG_PATH } from "../articles-helper.ts"
import { Unlisted } from "./head.tsx"
import { BlogPage, Masthead } from "./masthead.tsx"

const t = scope(texts, "communication.articles.gone")

/** `communication/articles/gone` (410) : un article retiré du blog, sans rien dire de lui. */
export const ArticleGone = () => (
  <Application title={t(".page_title")}>
    <Unlisted />
    <BlogPage>
      <Masthead />
      <section id="article_gone" className="flex flex-col items-center rounded-card border border-line bg-white px-6 py-10 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-mist text-mute">
          <Icon name="archive-box" size="lg" />
        </span>
        <h1 className="mt-4 font-display text-xl font-medium">{t(".title")}</h1>
        <p className="mt-1 text-sm text-mute">{t(".description")}</p>
        <div className="mt-5">
          <Button href={BLOG_PATH}>{t(".all_articles")}</Button>
        </div>
      </section>
    </BlogPage>
  </Application>
)
