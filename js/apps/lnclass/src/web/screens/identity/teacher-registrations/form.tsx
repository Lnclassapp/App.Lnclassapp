import type { ReactNode } from "react"
import type { TeacherRegistrationForm as Model } from "#contracts/identity/teacher-registrations.ts"
import texts from "#i18n/generated/identity/teacher_registrations.ts"
import { scope, toSentence } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Field } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"
import { PinPad } from "#web/components/pin-pad.tsx"
import type { ActionOptions } from "#web/lib/use-action.ts"
import { GenderPills, ModelErrors, SignupLinkInvalid, SignupRefusal, SignupStep, SignupSubmit } from "../../classroom/signup-parts.tsx"
import type { SignupSteps } from "../../classroom/use-signup-steps.ts"
import { usePhoneDigits } from "../use-phone-digits.ts"
import { SchoolFields, SEARCH_FORM } from "./school-fields.tsx"
import { SchoolPreview } from "./school-preview.tsx"

const t = scope(texts, "identity.teacher_registrations.form")
const LABELS = texts.activemodel.attributes["dtos/identity/teacher_registration_input"]
const CONTACT_INVALID = texts.activemodel.errors.models["dtos/identity/teacher_registration_input"].attributes.contact.invalid
const SCOPE = "teacher_registration"
const SIGNUP_PATH = "/teacher-signup"

type FormProps = {
  model: Model
  steps: SignupSteps
  start: number
  onFailure: NonNullable<ActionOptions<unknown>["onFailure"]>
}

/** Un seul formulaire en trois étapes : 1 Votre numéro, 2 Choisissez votre code secret, 3 Votre profil. */
export function TeacherRegistrationForm({ model, steps, start, onFailure }: FormProps) {
  const { entryContact, invite, inviteInvalid, values, materials, search, errors } = model
  const phone = usePhoneDigits(values.contact)
  const sponsor = invite && "sponsor" in invite ? invite.sponsor : null
  // Sans étape 1 (numéro repris de l'entrée), le refus du numéro, pris entre-temps, se dit aussi en haut de l'étape ouverte.
  const refusals = [...(errors.base ?? []), ...(entryContact ? (errors.contact ?? []) : [])]
  const alerts = (step: number): ReactNode => (
    <>
      {step === start && refusals.length > 0 && (
        <SignupRefusal id="teacher-registration-refusal" focused>
          {toSentence(refusals)}
        </SignupRefusal>
      )}
      {step === steps.first && inviteInvalid && (
        <SignupLinkInvalid id="invite-link-invalid">{texts.identity.teacher_registrations.new.invite_invalid}</SignupLinkInvalid>
      )}
    </>
  )
  return (
    <>
      {/* Sans JavaScript, « Chercher » n'envoie que la saisie de l'établissement ; un lien de parrainage garde ainsi son parrain. */}
      <form id={SEARCH_FORM} action={invite && sponsor !== null ? `/i/${invite.token}` : SIGNUP_PATH} method="get" />
      <ActionForm
        action={SIGNUP_PATH}
        scope={SCOPE}
        values={values}
        id="teacher-registration-form"
        className="flex-1 space-y-6"
        noValidate
        onKeyDown={steps.enter}
        onFailure={onFailure}
      >
        <ModelErrors errors={errors}>
          {invite && <input type="hidden" name={`${SCOPE}[invite_token]`} value={invite.token} autoComplete="off" />}

          {entryContact === null && (
            <SignupStep
              steps={steps}
              number={1}
              id="teacher-registration-section-contact"
              data-continue=""
              legend={t(".contact_step")}
              hint={t(".contact_step_hint")}
            >
              {alerts(1)}
              {sponsor !== null && (
                <p
                  id="sponsor-preview"
                  className="flex items-center gap-3 rounded-ln border border-brand/30 bg-brand-soft px-4 py-3 text-sm text-ink"
                >
                  <Icon name="user-plus" className="text-brand-strong" />
                  <span>{t(".sponsor", { name: sponsor })}</span>
                </p>
              )}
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
                data-invalid-message={CONTACT_INVALID}
                {...phone}
              />
              <Button size="lg" full id="teacher-registration-continue-1" onClick={steps.continue}>
                {t(".continue")}
              </Button>
            </SignupStep>
          )}

          <SignupStep
            steps={steps}
            number={2}
            id="teacher-registration-section-security"
            data-continue=""
            legend={t(".security")}
            hint={t(".security_hint")}
          >
            {alerts(2)}
            {entryContact !== null && <EntryNumber contact={entryContact} />}
            <div className="space-y-4">
              <PinPad
                prefix="teacher-registration"
                mode="step"
                error={errors.pin?.[0] ?? null}
                field={
                  <Field
                    name="pin"
                    label={LABELS.pin}
                    as="password"
                    reveal
                    required
                    minLength={4}
                    maxLength={4}
                    pattern="[0-9]{4}"
                    inputMode="numeric"
                    autoComplete="new-password"
                  />
                }
              >
                {(button) => (
                  <Button size="lg" full id="teacher-registration-continue-2" onClick={steps.continue} {...button}>
                    {t(".continue")}
                  </Button>
                )}
              </PinPad>
            </div>
          </SignupStep>

          <SignupStep steps={steps} number={3} id="teacher-registration-section-you" legend={t(".you")} hint={t(".you_hint")}>
            {alerts(3)}
            {invite && "preview" in invite ? (
              <SchoolPreview {...invite.preview} />
            ) : (
              search && <SchoolFields search={search} errors={errors} />
            )}
            <Field
              name="material_slug"
              label={LABELS.material_slug}
              as="select"
              required
              choices={materials.map(({ slug, name }) => [name, slug] as const)}
              prompt={t(".material_prompt")}
              hint={t(".material_hint")}
            />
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
            <GenderPills id="teacher-registration-gender" legend={LABELS.gender} label={(gender) => t(`.genders.${gender}`)} />
            <SignupSubmit
              id="teacher-registration-submit"
              submit={t(".submit")}
              submitting={t(".submitting")}
              terms={(links) => t.rich(".terms_html", links)}
              termsLink={t(".terms_link")}
              privacyLink={t(".privacy_link")}
            />
          </SignupStep>
        </ModelErrors>
      </ActionForm>
    </>
  )
}

/** Le numéro repris de l'entrée : rappelé, jamais redemandé ; « Ce n'est pas mon numéro » rouvre l'entrée. */
const EntryNumber = ({ contact }: { contact: string }) => (
  <>
    <div id="teacher-registration-number" className="rounded-ln bg-paper px-4 py-3">
      <p className="text-sm text-mute">{t(".number_label")}</p>
      <p className="mt-1 font-mono text-xl font-medium tracking-wider text-ink">{contact.match(/\d{2}/g)?.join(" ")}</p>
    </div>
    <p className="text-center text-sm">
      <A
        href="/teacher?fresh=1"
        id="teacher-registration-fix-number"
        preload={false}
        className="inline-flex min-h-tap items-center font-medium text-brand-strong underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-brand"
      >
        {t(".not_my_number")}
      </A>
    </p>
  </>
)
