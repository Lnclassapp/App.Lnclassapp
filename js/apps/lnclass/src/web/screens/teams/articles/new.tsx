import texts from "#i18n/generated/teams/articles.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useShellUser } from "#web/lib/shell-context.tsx"
import { ArticleStatusBadge, TEAM_BLOG_PATH } from "../../communication/article-status-helper.tsx"
import { ArticleForm } from "./form.tsx"

const t = scope(texts, "teams.articles.new")

/** L'auteur d'un nouvel article est le membre connecté : son nom est le choix « signé de son nom ». */
export function NewArticle() {
  const { name } = useShellUser()
  return (
    <Shell title={t(".title")}>
      <Modal
        title={t(".title")}
        id="article-modal"
        size="lg"
        open
        home={TEAM_BLOG_PATH}
        documentTitle={t(".title")}
        footer={
          <>
            <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
            <Button type="submit" form="article-form" id="article-submit">
              {t(".submit")}
            </Button>
          </>
        }
      >
        <p className="mb-5 flex flex-wrap items-center gap-2 text-sm text-mute">
          <ArticleStatusBadge status="draft" /> {t(".draft_notice")}
        </p>
        <ArticleForm action={TEAM_BLOG_PATH} method="post" authorName={name} />
      </Modal>
    </Shell>
  )
}
