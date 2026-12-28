import type { ClassroomCourseModel } from "#contracts/classroom/classroom-courses.ts"
import classroomCourses from "#i18n/generated/classroom/classroom_courses.ts"
import { scope } from "#i18n/index.ts"
import { Badge, SubjectBadge } from "#web/components/badge.tsx"
import { Card } from "#web/components/card.tsx"
import { BackLink } from "#web/components/page-header.tsx"
import { InnerHeader } from "#web/components/screens.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { PrepareSheets } from "#web/screens/catalog/courses/prepare-sheets.tsx"
import { RevisionSheet } from "#web/screens/catalog/courses/revision-sheet.tsx"
import { TeacherLesson } from "#web/screens/catalog/courses/teacher-lesson.tsx"

const t = scope(classroomCourses, "classroom.classroom_courses.show")

/** `classroom/classroom_courses/show` : une leçon vue depuis une classe, pour l'enseignant (deux écrans), l'équipe et la direction. */
export function Show({ lesson: model }: { lesson: ClassroomCourseModel }) {
  const classroomHref = `/classrooms/${model.classroomPublicId}`
  const lessonHref = `${classroomHref}/courses/${model.courseSlug}`
  const sheetHref = (domId: string) => `${lessonHref}/feuilles/${domId}`
  switch (model.view) {
    case "teacher":
      return (
        <Shell title={model.lesson.course.name} navKey="classrooms" inner>
          <TeacherLesson
            lesson={model.lesson}
            backHref={classroomHref}
            revisionHref={`${lessonHref}?view=revision`}
            sheetHref={sheetHref}
          />
        </Shell>
      )
    case "revision":
      return (
        <Shell title={model.courseName} navKey="classrooms" inner>
          <div className="mx-auto w-full max-w-180 space-y-6 pb-6">
            <InnerHeader title={t(".revision_title")} subtitle={model.courseName} backHref={lessonHref} />
            <section id="fiche-de-revision">
              <RevisionSheet revision={model.revision} />
            </section>
          </div>
        </Shell>
      )
    case "staff":
      return <StaffLesson lesson={model} classroomHref={classroomHref} sheetHref={sheetHref} />
  }
}

type StaffLessonProps = {
  lesson: Extract<ClassroomCourseModel, { view: "staff" }>
  classroomHref: string
  sheetHref: (domId: string) => string
}

function StaffLesson({ lesson, classroomHref, sheetHref }: StaffLessonProps) {
  const { course, classroomName, schoolName } = lesson
  return (
    <Shell title={course.name} navKey="classrooms">
      <BackLink label={classroomName} href={classroomHref} />
      <Card padding="md" className="mb-8">
        <div className="min-w-0 space-y-3">
          <p className="text-sm text-mute">{t(".context", { classroom: classroomName, school: schoolName })}</p>
          <h1 className="font-display text-2xl font-medium tracking-tight text-balance sm:text-3xl">{course.name}</h1>
          {course.subtitle?.trim() && <p className="text-mute">{course.subtitle}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <Badge>{[course.levelName, course.seriesName].filter((name) => name !== null).join(" ")}</Badge>
            <SubjectBadge name={course.materialName} category={course.materialCategory} />
          </div>
        </div>
      </Card>
      <div className="space-y-10">
        <section id="fiche-de-revision" aria-labelledby="revision_title">
          <h2 id="revision_title" className="mb-4 font-display text-xl font-medium">
            {t(".revision_title")}
          </h2>
          <RevisionSheet revision={lesson.revision} />
        </section>
        {/* Des cases seulement : la feuille se lit sur sa page dans la classe. */}
        <PrepareSheets prepare={lesson.prepare} href={sheetHref} />
      </div>
    </Shell>
  )
}
