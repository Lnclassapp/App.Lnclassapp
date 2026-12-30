import type { ClassPickerModel } from "#contracts/classroom/class-picker.ts"
import type { StudentRegistrationModel } from "#contracts/classroom/student-registrations.ts"
import studentRegistrations from "#i18n/generated/classroom/student_registrations.ts"
import common from "#i18n/generated/shared/common.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ActionForm } from "#web/components/action-form.tsx"
import { Field } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"
import type { ActionOptions } from "#web/lib/use-action.ts"
import { usePhoneDigits } from "../../identity/use-phone-digits.ts"
import { usePinMatch } from "../../identity/use-pin-match.ts"
import { GenderPills, ModelErrors, SignupLinkInvalid, SignupStep } from "../signup-parts.tsx"
import { useClassPicker } from "../use-class-picker.ts"
import type { SignupSteps } from "../use-signup-steps.ts"
import { ClassPicker } from "./class-picker.tsx"
import { StepAlerts } from "./step-alerts.tsx"
import { Submit } from "./submit.tsx"

const t = scope(studentRegistrations, "classroom.student_registrations.form")
const genders = scope(common, "genders")
const LABELS = studentRegistrations.activemodel.attributes["dtos/classroom/student_registration_input"]
const SCOPE = "student_registration"
const SEARCH_FORM = "student-signup-school"
export const SIGNUP_PATH = "/student-signup"

type FormProps = {
  model: StudentRegistrationModel
  steps: SignupSteps
  start: number
  onFailure: NonNullable<ActionOptions<unknown>["onFailure"]>
}

/** Un seul formulaire en trois étapes : 1 Ta classe, 2 Toi, 3 Ton code secret ; deux après l'entrée élève, sans numéro ni code. */
export function StudentRegistrationForm({ model, steps, start, onFailure }: FormProps) {
  const { isEntry, link, recap, picker, values, errors } = model
  const alerts = (step: number) => <StepAlerts model={model} step={step} start={start} floor={steps.first} />
  return (
    <>
      {/* Sans JavaScript, « Chercher » n'envoie que la saisie de l'établissement : jamais le code secret dans l'adresse. */}
      <form id={SEARCH_FORM} action={SIGNUP_PATH} method="get" />
      <ActionForm
        action={SIGNUP_PATH}
        scope={SCOPE}
        values={values}
        id="student-registration-form"
        className="flex-1 space-y-6"
        noValidate
        onKeyDown={steps.enter}
        onFailure={onFailure}
      >
        <ModelErrors errors={errors}>
          {link && (
            <>
              <Hidden name="link_token" value={link.token} />
              <Hidden name="arrival_source" value={link.arrivalSource} />
              <Hidden name="invite_code" value={link.inviteCode} />
            </>
          )}
          {picker && (
            <SignupStep
              steps={steps}
              number={1}
              id="student-registration-section-classroom"
              legend={t(".classroom")}
              hint={t(".classroom_hint")}
            >
              {model.linkInvalid && <SignupLinkInvalid id="classroom-link-invalid">{t(".link_invalid")}</SignupLinkInvalid>}
              {alerts(1)}
              <Cascade picker={picker} errors={errors} onChange={steps.cascadeChanged} />
            </SignupStep>
          )}
          <SignupStep
            steps={steps}
            number={2}
            id="student-registration-section-you"
            legend={t(".you")}
            hint={isEntry ? t(".you_hint_entry") : t(".you_hint")}
            onInput={steps.personChanged}
          >
            {alerts(2)}
            {/* Sur ordinateur, le panneau porte déjà la classe : ici elle est cachée. */}
            <div
              id="signup-classroom-recap"
              hidden={!recap || steps.recapHidden}
              className="rounded-ln border border-brand/30 bg-brand-soft px-4 py-3 lg:hidden"
            >
              <p className="text-xs tracking-wider text-mute uppercase">{t(".recap_label")}</p>
              <p className="text-base font-medium text-ink">
                {recap?.classroomName} · {recap?.schoolName}
              </p>
              <A
                href={otherClassroomPath(isEntry)}
                id="other-classroom"
                preload={false}
                onClick={link ? undefined : steps.restart}
                className="mt-1 inline-flex min-h-tap items-center text-sm font-medium text-brand-strong underline-offset-4 hover:underline"
              >
                {t(".other_classroom")}
              </A>
            </div>
            <Field
              name="last_name"
              label={LABELS.last_name}
              required
              maxLength={50}
              autoComplete="family-name"
              placeholder={t(".last_name_placeholder")}
            />
            <Field
              name="first_name"
              label={LABELS.first_name}
              required
              maxLength={80}
              autoComplete="given-name"
              placeholder={t(".first_name_placeholder")}
            />
            <GenderPills id="student-registration-gender" legend={LABELS.gender} label={(gender) => genders(`.${gender}`)} />
            {isEntry ? (
              <>
                <input type="hidden" name="entry_mode" value="1" autoComplete="off" />
                {errors.contact?.[0] && <EntryNumberTaken message={errors.contact[0]} />}
                <Submit />
              </>
            ) : (
              <ContactField value={values.contact} />
            )}
          </SignupStep>
          {!isEntry && (
            <SignupStep
              steps={steps}
              number={3}
              id="student-registration-section-security"
              legend={t(".security")}
              hint={t(".security_hint")}
            >
              {alerts(3)}
              <PinFields />
              <Submit />
            </SignupStep>
          )}
        </ModelErrors>
      </ActionForm>
    </>
  )
}

/** « Ce n'est pas ta classe ? » ; après l'entrée, le lien gardé en session s'oublie aussi. */
export const otherClassroomPath = (isEntry: boolean): string => (isEntry ? `${SIGNUP_PATH}?other_classroom=1` : SIGNUP_PATH)

const Hidden = ({ name, value }: { name: string; value: string | null }) => (
  <input type="hidden" name={`${SCOPE}[${name}]`} value={value ?? ""} autoComplete="off" />
)

type CascadeProps = { picker: ClassPickerModel; errors: StudentRegistrationModel["errors"]; onChange: SignupSteps["cascadeChanged"] }

const Cascade = ({ picker, errors, onChange }: CascadeProps) => (
  <div className="space-y-4" onChange={onChange}>
    <div id="signup-cascade">
      <ClassPicker
        scope={SCOPE}
        model={picker}
        picker={useClassPicker(picker)}
        errors={errors}
        newPath={SIGNUP_PATH}
        searchForm={SEARCH_FORM}
      />
    </div>
  </div>
)

/** Après l'entrée, le numéro ne se montre que s'il a été pris entre-temps : le message, et le lien qui rouvre l'entrée. */
const EntryNumberTaken = ({ message }: { message: string }) => (
  <div id="signup-entry-number" className="rounded-ln border border-line bg-white px-4 py-3">
    <p id="signup-entry-number-error" role="alert" className="flex items-center gap-1.5 text-sm font-medium text-error">
      <Icon name="exclamation-circle" variant="mini" size="sm" />
      {message}
    </p>
    <A
      href="/student?fresh=1"
      id="signup-entry-fix-number"
      preload={false}
      className="mt-1 inline-flex min-h-tap items-center text-sm font-medium text-brand-strong underline-offset-4 hover:underline"
    >
      {t(".entry_not_my_number")}
    </A>
  </div>
)

const ContactField = ({ value }: { value: string | null }) => (
  <Field
    name="contact"
    label={LABELS.contact}
    as="tel"
    required
    maxLength={20}
    inputMode="numeric"
    autoComplete="tel-national"
    placeholder={t(".contact_placeholder")}
    hint={t(".contact_hint")}
    {...usePhoneDigits(value)}
  />
)

const PIN_MATCH = { pinId: `${SCOPE}_pin`, confirmationId: `${SCOPE}_pin_confirmation`, statusId: "pin_match_status" }

function PinFields() {
  const { state, check } = usePinMatch(PIN_MATCH)
  const pin = { as: "password", reveal: true, required: true, maxLength: 4, inputMode: "numeric", autoComplete: "new-password" } as const
  return (
    <>
      <Field name="pin" label={LABELS.pin} hint={t(".pin_hint")} {...pin} onChange={check} />
      <div className="space-y-1.5">
        <Field name="pin_confirmation" label={LABELS.pin_confirmation} {...pin} onChange={check} />
        <p
          id={PIN_MATCH.statusId}
          aria-live="polite"
          hidden={state === null}
          className={`flex items-center gap-1.5 text-sm font-medium ${state === null ? "" : state === "ok" ? "text-success" : "text-error"}`}
        >
          {state && (
            <>
              <Icon name={state === "ok" ? "check-circle" : "x-circle"} variant="mini" size="sm" />
              {t(`.pin_match.${state}`)}
            </>
          )}
        </p>
      </div>
    </>
  )
}
