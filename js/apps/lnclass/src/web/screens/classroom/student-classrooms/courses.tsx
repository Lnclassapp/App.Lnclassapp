import type { StudentClassroomCourse } from "#contracts/classroom/student-classrooms.ts"
import studentClassrooms from "#i18n/generated/classroom/student_classrooms.ts"
import { scope } from "#i18n/index.ts"
import { REVEAL_LIMIT } from "#web/components/reveal.tsx"
import { Group, Row } from "#web/components/screens.tsx"
import { asset } from "#web/lib/asset.ts"
import { subjectIllustration } from "#web/lib/subjects.ts"

const t = scope(studentClassrooms, "classroom.student_classrooms")

/** « Fiches de cours » : une ligne par cours d'un exercice assigné. */
export function Courses({ courses }: { courses: readonly StudentClassroomCourse[] }) {
  if (courses.length === 0) return null
  return (
    <Group id="student_classroom_courses" title={t(".show.courses_title")} total={courses.length}>
      {courses.map(({ slug, name, materialName, materialSlug, assignedCount }, index) => {
        const { path, tint } = subjectIllustration(materialSlug)
        return (
          <Row
            key={slug}
            id={`course_${slug}`}
            title={name}
            href={`/courses/${slug}`}
            detail={`${materialName} · ${t(".course_card.assigned", { count: assignedCount })}`}
            icon={<img src={asset(path)} alt="" className="size-7" loading="lazy" />}
            tint={tint}
            folded={index >= REVEAL_LIMIT}
          />
        )
      })}
    </Group>
  )
}
