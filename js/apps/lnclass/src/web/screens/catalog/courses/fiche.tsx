import type { CourseSheetModel } from "#contracts/catalog/courses.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { InnerHeader } from "#web/components/screens.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { RevisionSheet } from "./revision-sheet.tsx"
import { SheetStyles } from "./sheets/styles.tsx"

const t = scope(courses, "catalog.courses")

/** `catalog/courses/fiche` : la fiche de révision d'une leçon, sur sa propre page ; chaque notion garde son ancre. */
export const CourseSheet = ({ sheet: { name, backHref, revision } }: { sheet: CourseSheetModel }) => (
  <Shell title={t(".fiche.page_title", { name })} navKey="courses" inner>
    <SheetStyles />
    <div id="student_revision" className="mx-auto w-full max-w-180 space-y-6 pb-6">
      <InnerHeader title={t(".show.revision_title")} subtitle={name} backHref={backHref} />
      <section id="fiche-de-revision" aria-labelledby="revision_title">
        <h2 id="revision_title" className="sr-only">
          {t(".show.revision_title")}
        </h2>
        <RevisionSheet revision={revision} />
      </section>
    </div>
  </Shell>
)
