import type { StudentClassroomModel, StudentTreatedExercise } from "#contracts/classroom/student-classrooms.ts"
import exercises from "#i18n/generated/assessment/exercises.ts"
import studentClassrooms from "#i18n/generated/classroom/student_classrooms.ts"
import { scope } from "#i18n/index.ts"
import { REVEAL_LIMIT } from "#web/components/reveal.tsx"
import { Group, InnerHeader, Row } from "#web/components/screens.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { asset } from "#web/lib/asset.ts"
import { subjectIllustration } from "#web/lib/subjects.ts"
import { GradeAndMedal } from "#web/screens/assessment/badges-helper.ts"
import { AssignedSheets } from "./assigned-sheets.tsx"
import { Courses } from "./courses.tsx"
import { Invite } from "./invite.tsx"
import { NoTeacher } from "./no-teacher.tsx"
import { PendingGaps } from "./pending-gaps.tsx"
import { Practice } from "./practice.tsx"

const t = scope(studentClassrooms, "classroom.student_classrooms.show")
const tType = scope(exercises, "assessment.exercises.show.exercise_types")

/** « Ma classe » : d'abord ce qui est à faire ; une section vide est masquée, et rien du tout propose de s'entraîner seul. */
export function StudentClassroom({ model }: { model: StudentClassroomModel }) {
  const { classroomName, schoolName, schoolYear, teacherSignupUrl, assignedSheets, pendingGaps, courses, treatedExercises } = model
  const level = [model.levelName, model.seriesName].filter((part) => part !== null).join(" · ")
  const subtitle = [classroomName, level === classroomName ? "" : level, schoolName, schoolYear].filter((part) => part.trim()).join(" · ")
  const isEmpty = [assignedSheets, pendingGaps, courses, treatedExercises].every(({ length }) => length === 0)
  return (
    <Shell title={t(".page_title")} inner>
      <div id="student_classroom" className="mx-auto w-full max-w-180 space-y-6 pb-6">
        <InnerHeader title={t(".title")} backHref="/students" subtitle={subtitle} />
        <Invite classroomName={classroomName} schoolName={schoolName} school={model.school} />
        {teacherSignupUrl && <NoTeacher classroom={classroomName} school={schoolName} link={teacherSignupUrl} />}
        <AssignedSheets sheets={assignedSheets} />
        <PendingGaps gaps={pendingGaps} />
        <Courses courses={courses} />
        {treatedExercises.length > 0 && (
          <Group id="student_classroom_treated" title={t(".treated_title")} total={treatedExercises.length}>
            {treatedExercises.map((exercise, index) => (
              <Treated key={exercise.lastSessionPublicId} exercise={exercise} folded={index >= REVEAL_LIMIT} />
            ))}
          </Group>
        )}
        {isEmpty && <Practice levelName={model.levelName} />}
      </div>
    </Shell>
  )
}

/** La note sur 20 et la médaille ; la ligne ouvre la dernière copie rendue. */
function Treated({ exercise, folded }: { exercise: StudentTreatedExercise; folded: boolean }) {
  const { path, tint } = subjectIllustration(exercise.materialSlug)
  return (
    <Row
      title={exercise.title}
      href={`/sessions/${exercise.lastSessionPublicId}/result`}
      detail={`${exercise.materialName} · ${tType.dynamic(`.${exercise.exerciseType}`)}`}
      icon={<img src={asset(path)} alt="" className="size-7" loading="lazy" />}
      tint={tint}
      trailing={<GradeAndMedal score={exercise.bestScorePercent} level={exercise.medal} />}
      folded={folded}
    />
  )
}
