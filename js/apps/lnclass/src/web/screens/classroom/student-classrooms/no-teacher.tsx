import studentClassrooms from "#i18n/generated/classroom/student_classrooms.ts"
import { scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"
import { InviteTeacher } from "../student-homes/invite-teacher.tsx"

const t = scope(studentClassrooms, "classroom.student_classrooms.no_teacher")

/** « Aucun enseignant sur Lnclass pour l'instant » : le même partage WhatsApp que sur l'accueil. */
export const NoTeacher = (invitation: { classroom: string; school: string; link: string }) => (
  <section
    id="student_classroom_no_teacher"
    aria-labelledby="student_classroom_no_teacher_title"
    className="flex flex-col items-center gap-2 rounded-card border border-line bg-white p-5 text-center shadow-card sm:p-6"
  >
    <span className="grid size-12 place-items-center rounded-full bg-brand-soft text-brand-strong" aria-hidden="true">
      <Icon name="user-plus" />
    </span>
    <h2 id="student_classroom_no_teacher_title" className="font-display text-lg leading-tight font-medium text-balance">
      {t(".title")}
    </h2>
    <p className="max-w-prose text-sm text-mute text-balance">{t(".description")}</p>
    <InviteTeacher {...invitation} />
  </section>
)
