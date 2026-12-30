import type { ClassroomGap } from "#contracts/classroom/classrooms.ts"
import classrooms from "#i18n/generated/classroom/classrooms.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Badge } from "#web/components/badge.tsx"
import { Icon } from "#web/components/icon.tsx"
import { REVEAL_LIMIT, RevealMore, useReveal } from "#web/components/reveal.tsx"
import { Group, Row } from "#web/components/screens.tsx"

const t = scope(classrooms, "classroom.classrooms.gaps")
const wave = scope(classrooms, "classroom.classrooms.wave_gaps")

export type GapsProps = { classroomPublicId: string; gaps: ClassroomGap[] }
const essentialHref = (classroomPublicId: string, { courseSlug, essentialSlug }: ClassroomGap) =>
  `/classrooms/${classroomPublicId}/courses/${courseSlug}#notion-${essentialSlug}`

/** Les fiches à revoir d'une classe, sur le cours et chez la direction. */
export function Gaps({ classroomPublicId, gaps }: GapsProps) {
  const reveal = useReveal(gaps.length)
  return (
    <section id="classroom_gaps" aria-labelledby="classroom_gaps_title" className="min-w-0">
      <h2 id="classroom_gaps_title" className="font-display text-xl font-medium">
        {t(".title")}
      </h2>
      <p className="mt-1 mb-4 text-sm text-mute">{t(".subtitle")}</p>
      <ul ref={reveal.ref} className="divide-y divide-line rounded-card border border-line bg-white shadow-card">
        {gaps.map((gap, index) => (
          <li
            key={`${gap.courseSlug}/${gap.essentialSlug}`}
            className="relative flex items-center gap-3 px-4 py-4 hover:bg-mist sm:px-5"
            {...reveal.item(index)}
          >
            <Icon name="light-bulb" className="text-warning" />
            <div className="min-w-0 flex-1">
              <A
                href={essentialHref(classroomPublicId, gap)}
                preload={false}
                className="block truncate font-medium text-ink after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-brand"
              >
                {gap.essentialName}
              </A>
            </div>
            <Badge tone="warning" size="sm">
              {t(".students", { count: gap.pendingCount })}
            </Badge>
            <Icon name="chevron-right" variant="mini" size="sm" className="text-mute" />
          </li>
        ))}
      </ul>
      <div className="mt-3">
        <RevealMore reveal={reveal} />
      </div>
    </section>
  )
}

/** Les mêmes, sur la page de la classe : une carte de lignes. */
export const WaveGaps = ({ classroomPublicId, gaps }: GapsProps) => (
  <Group id="classroom_gaps" title={wave(".title")} total={gaps.length}>
    {gaps.map((gap, index) => (
      <Row
        key={`${gap.courseSlug}/${gap.essentialSlug}`}
        title={gap.essentialName}
        detail={wave(".students", { count: gap.pendingCount })}
        href={essentialHref(classroomPublicId, gap)}
        icon={<Icon name="light-bulb" />}
        tint="bg-warning-soft text-warning"
        trailing={<Icon name="chevron-right" variant="mini" size="sm" className="text-mute" />}
        folded={index >= REVEAL_LIMIT}
      />
    ))}
  </Group>
)
