import type { TeacherHomeModel } from "#contracts/classroom/teacher-homes.ts"
import teacherHomes from "#i18n/generated/classroom/teacher_homes.ts"
import { scope } from "#i18n/index.ts"
import { Group } from "#web/components/screens.tsx"
import { ErrorState } from "#web/components/states.tsx"
import { REVEAL_LIMIT } from "#web/lib/reveal.ts"
import { onlyMaterial } from "../teacher-home-helper.ts"
import { TodayRow } from "./today-row.tsx"

const t = scope(teacherHomes, "classroom.teacher_homes.today")

/** « À faire aujourd'hui » : un geste par classe au plus, le plus urgent d'abord ; absente sans geste, jamais « rien à faire ». */
export function Today({ today: gestures, materials, on }: Pick<TeacherHomeModel, "today" | "materials" | "on">) {
  if (gestures === null)
    return (
      <section id="teacher_home_today" aria-label={t(".error_title")} className="min-w-0">
        <ErrorState title={t(".error_title")} message={t(".error_message")} retryHref="/teachers" retryLabel={t(".retry")} />
      </section>
    )
  if (gestures.length === 0) return null
  return (
    <Group id="teacher_home_today" title={t(".heading", { count: gestures.length })} total={gestures.length}>
      {gestures.map((gesture, index) => (
        <TodayRow
          key={gesture.classroomPublicId}
          gesture={gesture}
          on={on}
          folded={index >= REVEAL_LIMIT}
          material={onlyMaterial(materials)?.slug ?? null}
        />
      ))}
    </Group>
  )
}
