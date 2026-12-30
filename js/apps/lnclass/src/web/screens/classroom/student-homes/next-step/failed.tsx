import studentHomes from "#i18n/generated/classroom/student_homes.ts"
import { scope } from "#i18n/index.ts"
import { ErrorState } from "#web/components/states.tsx"

const t = scope(studentHomes, "classroom.student_homes.next_step.failed")

/** La lecture de la carte a échoué ; le reste de la page s'affiche. */
export const Failed = () => <ErrorState title={t(".title")} message={t(".message")} retryHref="/students" retryLabel={t(".retry")} />
