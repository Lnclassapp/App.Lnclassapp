import type { StudentFileStudent } from "#contracts/classroom/classroom-students.ts"
import classroomStudents from "#i18n/generated/classroom/classroom_students.ts"
import { l, scope } from "#i18n/index.ts"
import { Avatar } from "#web/components/avatar.tsx"

const t = scope(classroomStudents, "classroom.classroom_students.identity")

export const Identity = ({ student }: { student: StudentFileStudent }) => (
  <div id="student_file_identity" className="flex items-center gap-4">
    <Avatar name={student.displayName} src={student.photoUrl} size="lg" toneSeed={student.publicId} />
    <div className="min-w-0 space-y-1">
      <h1 className="font-display text-lg font-medium break-words">{student.displayName}</h1>
      <p className="text-sm text-mute">
        {student.contact && (
          <>
            <span title={t(".contact_masked")}>
              {t(".contact")}{" "}
              <span className="font-mono whitespace-nowrap">
                <span aria-hidden="true">{student.contact}</span>
                <span className="sr-only">{t(".contact_masked")}</span>
              </span>
            </span>
            {" · "}
          </>
        )}
        <span className="whitespace-nowrap">{t(".arrived", { date: l(student.joinedOn, "arrived") })}</span>
      </p>
    </div>
  </div>
)
