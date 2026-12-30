import contentStatus from "#i18n/generated/catalog/content_status.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import answerKeys from "#i18n/generated/teams/answer_keys.ts"
import { scope } from "#i18n/index.ts"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import { ContentStatusPanel, ContentTransitionItems } from "../content-status-helper.ts"

const t = scope(courses, "catalog.courses.role_actions")
const ts = scope(contentStatus, "catalog.content_status")
const tk = scope(answerKeys, "teams.answer_keys")

type RoleActionsProps = { course: { slug: string; name: string }; status: string }

/** `catalog/courses/_role_actions`, pour l'équipe : le statut et le menu ⋮ ; supprimer, toujours la dernière entrée, passe par une fenêtre. */
export function RoleActions({ course: { slug, name }, status }: RoleActionsProps) {
  const path = `/teams/courses/${slug}`
  const content = { type: "course", contentKey: slug, status } as const
  return (
    <div className="flex flex-wrap items-center gap-2 lg:shrink-0 lg:justify-end">
      <ContentStatusPanel {...content} />
      <Dropdown label={t(".menu", { name })} id="course-actions-menu">
        <DropdownItem href={`${path}/edit`} icon="pencil-square" modal>
          {t(".edit")}
        </DropdownItem>
        <DropdownItem href={`${path}/answer-key`} icon="clipboard-document-check">
          {tk(".menu")}
        </DropdownItem>
        <ContentTransitionItems {...content} />
        <DropdownItem href={`${path}/publish-all`} method="patch" icon="check-badge">
          {ts(".actions.publish_all")}
        </DropdownItem>
        <DropdownItem href={`${path}/deletion`} icon="trash" tone="danger" modal>
          {t(".delete")}
        </DropdownItem>
      </Dropdown>
    </div>
  )
}
