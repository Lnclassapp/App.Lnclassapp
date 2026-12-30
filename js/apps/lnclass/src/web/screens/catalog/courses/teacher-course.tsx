import { type CourseModel, coursesPath } from "#contracts/catalog/courses.ts"
import { Shell } from "#web/layouts/shell.tsx"
import { useBackHref } from "#web/lib/use-back-href.ts"
import { TeacherLesson } from "./teacher-lesson.tsx"

type TeacherCourseProps = { course: Extract<CourseModel, { view: "teacher" }> }

/** La leçon de l'enseignant. */
export function TeacherCourse({ course: { courseSlug, materialSlug, lesson } }: TeacherCourseProps) {
  const backHref = useBackHref(coursesPath({ material: materialSlug }), "/courses")
  const lessonHref = `/courses/${courseSlug}`
  return (
    <Shell title={lesson.course.name} navKey="courses" inner>
      <TeacherLesson
        lesson={lesson}
        backHref={backHref}
        revisionHref={`${lessonHref}/fiche`}
        sheetHref={(domId) => `${lessonHref}/feuilles/${domId}`}
      />
    </Shell>
  )
}
