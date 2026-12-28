import type { NotionProposal } from "#contracts/catalog/revision-sheets.ts"
import revisionSheets from "#i18n/generated/catalog/revision_sheets.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"

const t = scope(revisionSheets, "catalog.revision_sheets.todo")

/** « À revoir : fais cet exercice », sous le titre d'une notion ; sans exercice publié, le lien mène à la notion. */
export function Todo({ proposal: { courseSlug, essentialSlug, exercisePublicId } }: { proposal: NotionProposal }) {
  const course = `/courses/${courseSlug}`
  const href = exercisePublicId
    ? `${course}/feuilles/notion-${essentialSlug}#sheet-exercise-${exercisePublicId}`
    : `${course}#notion-${essentialSlug}`
  return (
    <p className="sheet-todo">
      {t(".label")}{" "}
      <A href={href} preload={false}>
        {t(".link")}
      </A>
    </p>
  )
}
