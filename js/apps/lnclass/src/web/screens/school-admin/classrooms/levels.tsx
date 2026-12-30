import type { HomeLevelModel } from "#contracts/school-admin/classrooms.ts"
import classrooms from "#i18n/generated/school_admin/classrooms.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Progress } from "#web/components/progress.tsx"
import { REVEAL_LIMIT } from "#web/components/reveal.tsx"
import { Group, Row } from "#web/components/screens.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { directionRatio } from "../direction-home-helper.ts"

const t = scope(classrooms, "school_admin.classrooms.levels")

/** « Devoirs rendus par niveau » : une ligne par niveau, qui y mène ; un détail pour le seul niveau le plus faible. */
export function Levels({ levels }: { levels: HomeLevelModel[] }) {
  if (levels.length === 0)
    return (
      <Card id="direction_home_levels" title={t(".title")}>
        <EmptyState title={t(".empty.title")} description={t(".empty.description")} icon="squares-2x2">
          <Button href="/school-admin/school" variant="secondary" size="sm">
            {t(".empty.action")}
          </Button>
        </EmptyState>
      </Card>
    )
  return (
    <Group id="direction_home_levels" title={t(".title")} total={levels.length}>
      {levels.map(({ slug, name, submitted, expected, weakest }, index) => {
        const ratio = directionRatio({ done: submitted, total: expected })
        const label = t(".row_label", { level: name, ratio })
        return (
          <Row
            key={slug}
            id={`level_${slug}`}
            folded={index >= REVEAL_LIMIT}
            title={name}
            detail={
              <>
                <Progress done={submitted} total={expected} label={label} />
                {weakest && <span className="mt-1 block">{t(".weakest", { level: name, count: submitted, submitted, expected })}</span>}
              </>
            }
            href={`/school-admin/levels/${slug}`}
            trailing={<span className="font-medium text-ink tabular-nums">{ratio}</span>}
            ariaLabel={label}
          />
        )
      })}
    </Group>
  )
}
