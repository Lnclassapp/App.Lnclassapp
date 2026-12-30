import { lazyRouteComponent } from "@tanstack/react-router"
import type { CourseModel, CoursesModel } from "#contracts/catalog/courses.ts"

// Le téléphone de l'élève ne télécharge pas les écrans des adultes. Le `loader` attend la vue du rôle :
// le serveur rend la page entière et un changement de page ne clignote pas.

export const courseViews = {
  teacher: lazyRouteComponent(() => import("./teacher-course.tsx"), "TeacherCourse"),
  staff: lazyRouteComponent(() => import("./staff-course.tsx"), "StaffCourse"),
}
export const coursesViews = {
  teacher: lazyRouteComponent(() => import("./teacher-courses.tsx"), "TeacherCourses"),
  staff: lazyRouteComponent(() => import("./staff-courses.tsx"), "StaffCourses"),
}

export async function withCourseView(model: CourseModel): Promise<CourseModel> {
  if (model.view === "teacher" || model.view === "staff") await courseViews[model.view].preload?.()
  return model
}

export async function withCoursesView(model: CoursesModel): Promise<CoursesModel> {
  if (model.view === "teacher" || model.view === "staff") await coursesViews[model.view].preload?.()
  return model
}
