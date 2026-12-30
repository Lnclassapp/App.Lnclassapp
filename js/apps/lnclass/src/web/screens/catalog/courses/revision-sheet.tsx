import type { RevisionLessonModel } from "#contracts/catalog/revision-sheets.ts"
import contentStatus from "#i18n/generated/catalog/content_status.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { ContentStatusMenu } from "../content-status-helper.ts"
import { Sheet } from "../revision-sheets/sheet.tsx"
import { useRevisionMore } from "../use-revision-more.ts"

const t = scope(courses, "catalog.courses.show")
const ts = scope(contentStatus, "catalog.content_status")

/** La « Fiche de révision » de la page d'une leçon, coupée après 50 mots ; null : la leçon n'a pas encore de fiche. */
export const RevisionSheet = ({ revision }: { revision: RevisionLessonModel | null }) =>
  revision ? <Foldable revision={revision} /> : <EmptyState title={t(".revision_empty")} icon="document-text" />

function Foldable({ revision }: { revision: RevisionLessonModel }) {
  const { root, button, ready, folded, toggle } = useRevisionMore(revision)
  const expanded = ready && !folded
  return (
    <div ref={root}>
      <Sheet
        sheet={revision}
        folded={folded}
        statusMenu={({ slug, name, status }) =>
          status && <ContentStatusMenu type="essential" contentKey={slug} status={status} label={ts(".menu.essential", { name })} />
        }
      />
      {revision.cut && (
        <>
          <div className="mt-4 flex justify-center">
            <Button ref={button} variant="secondary" hidden={!ready} aria-expanded={expanded} onClick={toggle}>
              <span>{expanded ? t(".revision_less") : t(".revision_more")}</span>
              <Icon name="chevron-down" className={expanded ? "rotate-180" : undefined} />
            </Button>
          </div>
          <p className="sr-only" aria-live="polite">
            {expanded && t(".revision_shown")}
          </p>
        </>
      )}
    </div>
  )
}
