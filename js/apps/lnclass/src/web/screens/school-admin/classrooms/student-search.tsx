import classrooms from "#i18n/generated/school_admin/classrooms.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { StudentSearchForm } from "../student-searches/form.tsx"

const t = scope(classrooms, "school_admin.classrooms.student_search")

/** « Chercher un élève » de l'accueil, et le seul chemin vers « Anciens élèves ». */
export const StudentSearch = () => (
  <section id="direction_home_student_search">
    <StudentSearchForm plain />
    <A
      href="/school-admin/students/departed"
      id="departed-students-link"
      className="mt-1 inline-flex min-h-tap items-center px-4 text-sm font-medium text-brand-strong focus-visible:outline-2 focus-visible:outline-brand"
    >
      {t(".departed")}
    </A>
  </section>
)
