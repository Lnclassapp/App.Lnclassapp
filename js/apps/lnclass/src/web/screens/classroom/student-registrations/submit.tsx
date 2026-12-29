import studentRegistrations from "#i18n/generated/classroom/student_registrations.ts"
import { scope } from "#i18n/index.ts"
import { SignupSubmit } from "../signup-parts.tsx"

const t = scope(studentRegistrations, "classroom.student_registrations.form")

/** La fin de la dernière étape : le code secret, ou « Toi » après l'entrée élève. Le bouton n'attend pas de classe cochée. */
export const Submit = () => (
  <SignupSubmit
    id="student-registration-submit"
    submit={t(".submit")}
    submitting={t(".submitting")}
    terms={(links) => t.rich(".terms_html", links)}
    termsLink={t(".terms_link")}
    privacyLink={t(".privacy_link")}
  />
)
