import { A } from "#web/components/a.tsx"

export const TEACHERS_PATH = "/school-admin/teachers"

/** « ← Enseignants », en tête des pages sœurs de la liste. */
export const BackToTeachers = ({ children }: { children: string }) => (
  <A
    href={TEACHERS_PATH}
    id="back-to-teachers"
    className="mb-4 inline-flex min-h-tap items-center text-sm font-medium text-brand-strong underline-offset-4 hover:underline"
  >
    {children}
  </A>
)
