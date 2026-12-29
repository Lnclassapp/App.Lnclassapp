import { Suspense } from "react"
import type { CoursesModel } from "#contracts/catalog/courses.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { Shell } from "#web/layouts/shell.tsx"
import { MaterialLessons } from "./material.tsx"
import { StudentCourses } from "./student-courses.tsx"
import { coursesViews } from "./views.ts"

const t = scope(courses, "catalog.courses.index")

/** `catalog/courses/index` : le catalogue des leçons, pour chaque rôle. */
export function CoursesIndex({ courses: model }: { courses: CoursesModel }) {
  switch (model.view) {
    case "material":
      return <MaterialLessons lessons={model} />
    case "student":
      return (
        <Shell title={model.title?.name ?? t(".page_title")} navKey="courses">
          <StudentCourses courses={model} />
        </Shell>
      )
    case "teacher":
      return (
        <Suspense>
          <coursesViews.teacher courses={model} />
        </Suspense>
      )
    case "staff":
      return (
        <Suspense>
          <coursesViews.staff courses={model} />
        </Suspense>
      )
  }
}
