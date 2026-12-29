import { type CourseModel, coursesPath } from "#contracts/catalog/courses.ts"
import courses from "#i18n/generated/catalog/courses.ts"
import { scope } from "#i18n/index.ts"
import { Badge, SubjectBadge } from "#web/components/badge.tsx"
import { Card } from "#web/components/card.tsx"
import { BackLink } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { levelName } from "./course-card.tsx"
import { PrepareSheets } from "./prepare-sheets.tsx"
import { RevisionSheet } from "./revision-sheet.tsx"
import { RoleActions } from "./role-actions.tsx"
import { StudentLesson } from "./student-lesson.tsx"
import { TeacherLesson } from "./teacher-lesson.tsx"
import { useBackHref } from "./use-back-href.ts"

const t = scope(courses, "catalog.courses.show")
const CATALOG = "/courses"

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
      return <TeacherCourse course={model} />
    case "staff":
      return <StaffCourse course={model} />
  }
}

function TeacherCourse({ course: { courseSlug, materialSlug, lesson } }: { course: Extract<CourseModel, { view: "teacher" }> }) {
  const backHref = useBackHref(coursesPath({ material: materialSlug }), CATALOG)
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

/** L'équipe et la direction : tout est sur la page, la fiche comprise. */
function StaffCourse({ course: { course, status, revision, prepare } }: { course: Extract<CourseModel, { view: "staff" }> }) {
  const backHref = useBackHref(CATALOG, CATALOG)
  return (
    <Shell title={course.name} navKey="courses">
      <BackLink label={t(".back")} href={backHref} />
      <div id="course_header" className="mb-8">
        <Card padding="md">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 space-y-3">
              <h1 className="font-display text-2xl font-medium tracking-tight text-balance sm:text-3xl">{course.name}</h1>
              {course.subtitle?.trim() && <p className="text-mute">{course.subtitle}</p>}
              <div className="flex flex-wrap items-center gap-2">
                <SubjectBadge name={course.materialName} category={course.materialCategory} />
                <Badge>{levelName(course)}</Badge>
              </div>
            </div>
            {status !== null && <RoleActions course={course} status={status} />}
          </div>
        </Card>
      </div>
      <div className="space-y-10">
        <section id="fiche-de-revision" aria-labelledby="revision_title">
          <h2 id="revision_title" className="mb-4 font-display text-xl font-medium">
            {t(".revision_title")}
          </h2>
          <RevisionSheet revision={revision} />
        </section>
        <PrepareSheets prepare={prepare} href={(domId) => `/courses/${course.slug}/feuilles/${domId}`} />
      </div>
    </Shell>
  )
}
