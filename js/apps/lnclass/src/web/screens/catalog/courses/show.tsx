import { Suspense } from "react"
import type { CourseModel } from "#contracts/catalog/courses.ts"
import { Shell } from "#web/layouts/shell.tsx"
import { StudentLesson } from "./student-lesson.tsx"
import { courseViews } from "./views.ts"

/** `catalog/courses/show` : la page d'une leçon, pour chaque rôle. */
export function CourseShow({ course: model }: { course: CourseModel }) {
  switch (model.view) {
    case "student":
      return (
        <Shell title={model.course.name} navKey="courses" inner>
          <StudentLesson lesson={model} />
        </Shell>
      )
    case "teacher":
      return (
        <Suspense>
          <courseViews.teacher course={model} />
        </Suspense>
      )
    case "staff":
      return (
        <Suspense>
          <courseViews.staff course={model} />
        </Suspense>
      )
  }
}
