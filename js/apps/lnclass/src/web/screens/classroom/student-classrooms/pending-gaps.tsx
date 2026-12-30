import type { StudentPendingGap } from "#contracts/classroom/student-classrooms.ts"
import studentClassrooms from "#i18n/generated/classroom/student_classrooms.ts"
import { scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"
import { REVEAL_LIMIT } from "#web/components/reveal.tsx"
import { Group, Row } from "#web/components/screens.tsx"

const t = scope(studentClassrooms, "classroom.student_classrooms.pending_gaps")

/** « Notions à revoir » : chaque ligne mène à l'exercice à refaire, sinon à la notion de la leçon. */
export function PendingGaps({ gaps }: { gaps: readonly StudentPendingGap[] }) {
  if (gaps.length === 0) return null
  return (
    <Group id="student_classroom_gaps" title={t(".title")} total={gaps.length}>
      {gaps.map((gap, index) => (
        <Row
          key={gap.essentialSlug}
          title={gap.essentialName}
          href={gapPath(gap)}
          ariaLabel={t(".redo_label", { essential: gap.essentialName })}
          icon={<Icon name="light-bulb" />}
          folded={index >= REVEAL_LIMIT}
        />
      ))}
    </Group>
  )
}

const gapPath = ({ courseSlug, essentialSlug, exercisePublicId }: StudentPendingGap): string =>
  exercisePublicId === null
    ? `/courses/${courseSlug}#notion-${essentialSlug}`
    : `/courses/${courseSlug}/feuilles/notion-${essentialSlug}#sheet-exercise-${exercisePublicId}`
