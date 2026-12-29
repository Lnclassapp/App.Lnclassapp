import type { NewCourseModel } from "#contracts/teams/courses.ts"
import courses from "#i18n/generated/teams/courses.ts"
import { scope } from "#i18n/index.ts"
import { ContentWindow } from "../content-window.tsx"
import { CourseForm } from "./form.tsx"

const t = scope(courses, "teams.courses.new")

export const NewCourse = ({ options }: NewCourseModel) => (
  <ContentWindow
    id="course-modal"
    home="/courses"
    form="course-form"
    title={t(".title")}
    status="draft"
    notice={t(".draft_notice")}
    submit={t(".submit")}
    cancel={t(".cancel")}
  >
    <CourseForm action="/teams/courses" method="post" options={options} />
  </ContentWindow>
)
