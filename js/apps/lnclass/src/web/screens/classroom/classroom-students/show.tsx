import type { StudentFileModel } from "#contracts/classroom/classroom-students.ts"
import classroomStudents from "#i18n/generated/classroom/classroom_students.ts"
import { scope } from "#i18n/index.ts"
import { BackLink } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useShellUser } from "#web/lib/shell-context.tsx"
import { Assignments } from "./assignments.tsx"
import { Identity } from "./identity.tsx"
import { Manage } from "./manage.tsx"
import { SelfPracticeList } from "./self-practice.tsx"
import { Summary } from "./summary.tsx"
import { TeacherFile } from "./teacher-file.tsx"

const t = scope(classroomStudents, "classroom.classroom_students.show")

export type StudentFileProps = { file: StudentFileModel }

/** La fiche d'un élève dans sa classe. La direction la lit seulement : ni liens vers les pages de l'enseignant, ni « Gérer » (B-011). */
export function Show({ file }: StudentFileProps) {
  const role = useShellUser()?.role
  const { classroom, student } = file
  return (
    <Shell title={t(".title", { name: student.displayName, classroom: classroom.name })} navKey="classrooms">
      {role === "teacher" ? <TeacherFile file={file} /> : <StaffFile file={file} readingOnly={role === "school_admin"} />}
    </Shell>
  )
}

/** L'équipe et la direction. ≥ lg : résumé et gestion à gauche, exercices et « fait seul » à droite ; au téléphone, l'ordre du fichier. */
function StaffFile({ file, readingOnly }: StudentFileProps & { readingOnly: boolean }) {
  const { classroom, student } = file
  return (
    <div className="lg:mx-auto lg:max-w-228">
      <BackLink label={classroom.name} href={`${readingOnly ? "/school-admin" : ""}/classrooms/${classroom.publicId}`} />
      <div className="space-y-8">
        <Identity student={student} />
        <div className="space-y-8 lg:grid lg:grid-cols-2 lg:grid-rows-fit-fill-fit lg:items-start lg:gap-x-8 lg:space-y-0">
          <Summary file={file} />
          <Assignments classroomPublicId={classroom.publicId} assignments={file.assignments} linked={!readingOnly} />
          <SelfPracticeList file={file} linked={!readingOnly} />
          {!readingOnly && <Manage file={file} />}
        </div>
      </div>
    </div>
  )
}
