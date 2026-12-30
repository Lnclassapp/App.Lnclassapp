import { useState } from "react"
import type { EditArticleModel } from "#contracts/teams/articles.ts"
import texts from "#i18n/generated/teams/articles.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import type { Errors } from "#web/lib/api.ts"
import { ArticleStatusBadge, TEAM_BLOG_PATH } from "../../communication/article-status-helper.tsx"
import { ArticleForm } from "./form.tsx"

const t = scope(texts, "teams.articles.edit_modal")

type EditProps = {
  model: EditArticleModel
  /** Ce qui manque à une publication refusée : dit en tête de la fenêtre et sous chaque champ, jusqu'à l'enregistrement suivant. */
  refused?: Errors
  onClose?: () => void
}

export function EditArticleModal({ model: { article, form, coverUrl, images }, refused, onClose }: EditProps) {
  const [missing, setMissing] = useState(refused ?? null)
  return (
    <Modal
      title={t(".title")}
      id="article-modal"
      size="lg"
      open
      home={TEAM_BLOG_PATH}
      documentTitle={t(".title")}
      {...(onClose && { onClose })}
      footer={
        <>
          <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
          <Button type="submit" form="article-form" id="article-submit">
            {t(".submit")}
          </Button>
        </>
      }
    >
      {missing && (
        <div
          id="article_publish_refused"
          role="alert"
          className="mb-5 flex items-start gap-2 rounded-ln bg-error-soft px-4 py-3 text-sm text-error"
        >
          <Icon name="exclamation-triangle" variant="mini" size="sm" className="mt-0.5 shrink-0" />
          <div className="space-y-1">
            <p className="font-medium">{t(".refused_title")}</p>
            <p>{t(".refused_body")}</p>
            <ul className="list-disc pl-5">
              {Object.entries(missing).flatMap(([field, messages = []]) =>
                messages.map((message) => <li key={`${field} ${message}`}>{message}</li>),
              )}
            </ul>
          </div>
        </div>
      )}
      <p className="mb-5 flex flex-wrap items-center gap-2 text-sm text-mute">
        <ArticleStatusBadge status={article.status} /> {t(".status_notice")}
        {article.status === "published" && ` ${t(".published_notice")}`}
      </p>
      <ArticleForm
        action={`${TEAM_BLOG_PATH}/${article.publicId}`}
        method="patch"
        article={article}
        values={form}
        coverUrl={coverUrl}
        images={images}
        authorName={article.authorName}
        refused={missing}
        onRefusedAgain={() => setMissing(null)}
      />
    </Modal>
  )
}
