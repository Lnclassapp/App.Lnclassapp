import type { ArticleStatus } from "#contracts/communication/articles.ts"
import type { RefusedPublicationModel, TeamArticleRow } from "#contracts/teams/articles.ts"
import texts from "#i18n/generated/teams/articles.ts"
import { scope } from "#i18n/index.ts"
import { Badge, type BadgeTone } from "#web/components/badge.tsx"
import { DropdownItem } from "#web/components/dropdown.tsx"
import type { IconName } from "#web/components/icon.tsx"
import { useAction } from "#web/lib/use-action.ts"
import { articlePath } from "./articles-helper.ts"

const t = scope(texts, "teams.articles")
export const TEAM_BLOG_PATH = "/teams/blog"

/** Les mêmes tons que le catalogue : un état a une seule apparence dans toute l'application. */
const TONES: Record<ArticleStatus, BadgeTone> = { draft: "warning", published: "success", archived: "neutral" }
type Transition = { key: "publish" | "archive" | "republish"; icon: IconName; action: "publish" | "archive" }
/** Le seul geste possible depuis chaque état. */
const TRANSITIONS: Record<ArticleStatus, Transition> = {
  draft: { key: "publish", icon: "check-circle", action: "publish" },
  published: { key: "archive", icon: "archive-box", action: "archive" },
  archived: { key: "republish", icon: "arrow-uturn-up", action: "publish" },
}

export const ArticleStatusBadge = ({ status }: { status: ArticleStatus }) => (
  <Badge tone={TONES[status]} dot>
    {t(`.status.${status}`)}
  </Badge>
)

type MenuProps = { article: Pick<TeamArticleRow, "publicId" | "slug" | "status">; onRefused: (refused: RefusedPublicationModel) => void }
/** Le menu ⋮ d'un article. Une publication refusée revient avec la fiche et ce qui lui manque : la liste l'ouvre en fenêtre. */
export function ArticleMenuItems({ article: { publicId, slug, status }, onRefused }: MenuProps) {
  const path = `${TEAM_BLOG_PATH}/${publicId}`
  const { key, icon, action } = TRANSITIONS[status]
  const { run } = useAction({
    onFailure: ({ errors, data }) => {
      if (Object.keys(errors).length > 0) onRefused(data as RefusedPublicationModel)
    },
  })
  return (
    <div id={`article_transitions_${publicId}`} className="contents" role="none">
      <DropdownItem href={`${path}/edit`} icon="pencil-square" modal>
        {t(".menu.edit")}
      </DropdownItem>
      <DropdownItem href={articlePath(slug)} icon="eye">
        {t(status === "published" ? ".menu.view" : ".menu.preview")}
      </DropdownItem>
      <DropdownItem icon={icon} onSelect={() => void run(`${path}/${action}`, { method: "patch" })}>
        {t(`.menu.${key}`)}
      </DropdownItem>
    </div>
  )
}
