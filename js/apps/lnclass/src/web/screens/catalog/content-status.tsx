import { CONTENT_STATUSES, type ContentStatus, transitionContentStatus } from "@lnclass/domain/shared/content-status"
import messages from "#i18n/generated/catalog/content_status.ts"
import { scope } from "#i18n/index.ts"
import { Badge, type BadgeTone } from "#web/components/badge.tsx"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import type { IconName } from "#web/components/icon.tsx"

const t = scope(messages, "catalog.content_status")

export type ContentType = "course" | "essential" | "exercise"
/** contentKey : le slug d'une leçon ou d'une notion, le public_id d'un exercice. */
type ContentProps = { type: ContentType; contentKey: string; status: string }

const TONES: Readonly<Record<ContentStatus, BadgeTone>> = { draft: "warning", published: "success", archived: "neutral" }
const ACTIONS: Readonly<Partial<Record<ContentStatus, { action: "publish" | "archive"; icon: IconName }>>> = {
  published: { action: "publish", icon: "check-circle" },
  archived: { action: "archive", icon: "archive-box" },
}

const known = (status: string): ContentStatus => {
  const found = CONTENT_STATUSES.find((name) => name === status)
  if (!found) throw new RangeError(`statut inconnu : ${status}`)
  return found
}
const pathOf = (type: ContentType, key: string): string => `/teams/${type}s/${key}`

export const ContentStatusBadge = ({ status }: { status: string }) => (
  <Badge tone={TONES[known(status)]} dot>
    {t(`.${known(status)}`)}
  </Badge>
)

/** Le statut dans l'en-tête d'un contenu, pour l'équipe. */
export const ContentStatusPanel = ({ type, contentKey, status }: ContentProps) => (
  <div id={`content_status_${type}_${contentKey}`} className="flex flex-wrap items-center gap-2">
    <ContentStatusBadge status={status} />
  </div>
)

/** Une entrée de menu par changement de statut permis ; un parent non publié est refusé à l'envoi, avec sa raison. */
export function ContentTransitionItems({ type, contentKey, status }: ContentProps) {
  const from = known(status)
  return (
    <div id={`content_transitions_${type}_${contentKey}`} className="contents" role="none">
      {CONTENT_STATUSES.map((to) => {
        const target = ACTIONS[to]
        if (!target || !transitionContentStatus({ from, to, parentPublished: true }).ok) return null
        return (
          <DropdownItem key={to} href={`${pathOf(type, contentKey)}/${target.action}`} method="patch" icon={target.icon}>
            {t(`.actions.${target.action}`)}
          </DropdownItem>
        )
      })}
    </div>
  )
}

/** Le statut et le menu ⋮ d'une notion ou d'un exercice, là où il se lit dans la leçon ; son texte se corrige à tout statut. */
export function ContentStatusMenu({ label, ...content }: ContentProps & { label: string }) {
  const { type, contentKey } = content
  return (
    <div className="my-2 flex flex-wrap items-center gap-2 font-sans text-base text-ink print:hidden">
      <ContentStatusPanel {...content} />
      <Dropdown label={label} id={`${type}-actions-menu-${contentKey}`} fixed>
        <DropdownItem href={`${pathOf(type, contentKey)}/texte`} icon="pencil-square" modal>
          {t(".actions.edit_text")}
        </DropdownItem>
        <ContentTransitionItems {...content} />
      </Dropdown>
    </div>
  )
}
