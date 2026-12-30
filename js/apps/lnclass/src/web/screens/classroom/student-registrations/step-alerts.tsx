import type { StudentRegistrationModel } from "#contracts/classroom/student-registrations.ts"
import studentRegistrations from "#i18n/generated/classroom/student_registrations.ts"
import { scope, toSentence } from "#i18n/index.ts"
import { SignupRefusal } from "../signup-parts.tsx"

const t = scope(studentRegistrations, "classroom.student_registrations.form")

type Props = { model: StudentRegistrationModel; step: number; start: number; floor: number }

/** Le refus général, en haut de l'étape ouverte ; trop de tentatives, en haut de la première étape qui existe. */
export const StepAlerts = ({ model: { errors, rateLimited }, step, start, floor }: Props) => (
  <>
    {step === start && errors.base && errors.base.length > 0 && (
      <SignupRefusal id="student-registration-refusal" focused>
        {toSentence(errors.base)}
      </SignupRefusal>
    )}
    {rateLimited && step === floor && (
      <SignupRefusal id="signup-rate-limited">{floor === 1 ? t(".rate_limited") : t(".rate_limited_link")}</SignupRefusal>
    )}
  </>
)
