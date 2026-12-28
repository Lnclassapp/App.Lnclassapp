import type { RevisionNotionModel } from "#contracts/catalog/revision-sheets.ts"
import revisionSheets from "#i18n/generated/catalog/revision_sheets.ts"
import { scope } from "#i18n/index.ts"
import { RichHtml } from "#web/components/rich-html.tsx"
import { type GuestPractice, Result } from "../practice-checks/result.tsx"
import { sheetText } from "../sheet-text-helper.ts"

const t = scope(revisionSheets, "catalog.revision_sheets.practice")

type PracticeProps = {
  notion: Pick<RevisionNotionModel, "slug"> & { practice: NonNullable<RevisionNotionModel["practice"]> }
  courseSlug: string
  /** Les attributs de la coupe (« Voir plus »). */
  rest?: { "data-rest"?: ""; hidden?: boolean }
  guest?: GuestPractice | undefined
}

/** « Je m'entraîne », entre l'exemple et le piège : l'énoncé, les cases et les indices ; verdicts et corrigé viennent du serveur. */
export function Practice({ notion: { slug, practice }, courseSlug, rest, guest }: PracticeProps) {
  const titleId = `notion-${slug}-practice-title`
  return (
    <div className="sheet-card" data-tone="practice" {...rest}>
      <p className="sheet-card-title" id={titleId}>
        {t(".title")}
      </p>
      {practice.statement.trim() && <RichHtml as="p" className="sheet-text" html={sheetText(practice.statement)} math />}
      <Result courseSlug={courseSlug} notionSlug={slug} practice={practice} titleId={titleId} guest={guest} />
    </div>
  )
}
