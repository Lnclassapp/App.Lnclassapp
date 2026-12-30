import type { EditArticleModel } from "#contracts/teams/articles.ts"
import texts from "#i18n/generated/teams/articles.ts"
import { scope } from "#i18n/index.ts"
import { Shell } from "#web/layouts/shell.tsx"
import { EditArticleModal } from "./edit-modal.tsx"

const t = scope(texts, "teams.articles.edit_modal")

export const EditArticle = ({ model }: { model: EditArticleModel }) => (
  <Shell title={t(".title")}>
    <EditArticleModal model={model} />
  </Shell>
)
