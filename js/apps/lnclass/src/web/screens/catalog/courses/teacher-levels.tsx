import { parameterize } from "@lnclass/domain/shared/natural-key"
import type { TeacherLessonRow } from "#contracts/catalog/courses.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { cx } from "#web/lib/cx.ts"
import { levelName } from "./course-names.ts"
import { LessonTile } from "./lesson-tile.tsx"

const t = scope(courses, "catalog.courses.teacher_levels")

type TeacherLevelsProps = {
  rows: readonly TeacherLessonRow[]
  /** Un seul niveau, choisi sur l'accueil : l'en-tête le dit, son titre n'est que lu. */
  levelScreen: boolean
}

/** `catalog/courses/_teacher_levels` : les leçons en tuiles, une carte blanche par niveau. */
export const TeacherLevels = ({ rows, levelScreen }: TeacherLevelsProps) => (
  <div id="courses_list" className="space-y-6">
    {[...Map.groupBy(rows, levelName)].map(([level, lessons]) => {
      const id = `courses_level_${levelKey(lessons[0])}`
      return (
        <section key={level} id={id} aria-labelledby={`${id}_title`}>
          <h2 id={`${id}_title`} className={cx("px-1 pb-2 text-sm font-medium text-mute", levelScreen && "sr-only")}>
            {t(".title", { level, count: lessons.length })}
          </h2>
          <ul className="grid grid-cols-4 gap-x-1 gap-y-5 overflow-hidden rounded-card bg-white px-2 pt-4 pb-3 lg:grid-cols-8">
            {lessons.map((course) => (
              <LessonTile key={course.slug} course={course} />
            ))}
          </ul>
        </section>
      )
    })}
  </div>
)

const levelKey = (row: TeacherLessonRow | undefined): string =>
  parameterize([row?.levelName, row?.seriesName].filter((name) => name != null).join("_"))
