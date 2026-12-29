import { useState } from "react"
import type { CourseDeletionModel } from "#contracts/teams/courses.ts"
import courses from "#i18n/generated/teams/courses.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useFrame } from "#web/lib/frame.ts"
import { DeletionDialog, deletionTitle } from "./deletion-dialog.tsx"

const t = scope(courses, "teams.courses.deletion")

/** En fenêtre depuis le menu ⋮ de la leçon ; seule, une page avec son retour à la leçon. */
export function CourseDeletion(loaded: CourseDeletionModel) {
  const [refusedSince, setRefusedSince] = useState(false)
  const course = { ...loaded, refused: loaded.refused || refusedSince }
  const isFramed = useFrame() !== null
  return (
    <Shell title={deletionTitle(course)} navKey="courses">
      {!isFramed && (
        <A
          href={`/courses/${course.slug}`}
          id="back-to-course"
          className="mb-4 inline-flex min-h-tap items-center text-sm font-medium text-brand-strong underline-offset-4 hover:underline"
        >
          {t(".back")}
        </A>
      )}
      <DeletionDialog {...course} onRefused={() => setRefusedSince(true)} />
    </Shell>
  )
}
