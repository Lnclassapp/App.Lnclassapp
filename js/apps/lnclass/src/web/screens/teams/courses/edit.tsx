import type { EditCourseModel } from "#contracts/teams/courses.ts"
import courses from "#i18n/generated/teams/courses.ts"
import { scope } from "#i18n/index.ts"
import { ModalLink } from "#web/components/frame.tsx"
import { ContentWindow } from "../content-window.tsx"
import { CourseForm } from "./form.tsx"

const t = scope(courses, "teams.courses.edit")

/** Ce formulaire ne porte que la leçon ; ses notions et ses exercices se réimportent. */
export const EditCourse = ({ slug, status, values, options }: EditCourseModel) => (
  <ContentWindow
    id="course-modal"
    home={`/courses/${slug}`}
    form="course-form"
    title={t(".title")}
    status={status}
    notice={t(".status_notice")}
    submit={t(".submit")}
    cancel={t(".cancel")}
  >
    <p id="course-import-notice" className="mb-5 text-sm text-mute">
      {t(".import_notice")}{" "}
      <ModalLink href="/teams/imports/new?kind=course_tree" className="font-medium text-brand underline">
        {t(".import_link")}
      </ModalLink>
    </p>
    <CourseForm action={`/teams/courses/${slug}`} method="patch" options={options} values={values} />
  </ContentWindow>
)
