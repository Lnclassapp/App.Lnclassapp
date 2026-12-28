import texts from "#i18n/generated/identity/school_staff_registrations.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { Button } from "#web/components/button.tsx"
import { Field } from "#web/components/field.tsx"
import { StaffPositionFieldset } from "#web/components/school-staff.tsx"
import { GenderFieldset } from "../gender-fieldset.tsx"
import { FormSection } from "../welcome-frame.tsx"

const t = scope(texts, "identity.school_staff_registrations.form")
const attribute = scope(texts, "activemodel.attributes.dtos/identity/school_staff_registration_input")

/** Le formulaire d'inscription de la direction. */
export const SchoolStaffRegistrationForm = ({ onRateLimited }: { onRateLimited: () => void }) => (
  <ActionForm
    action="/school-staff-signup"
    scope="school_staff_registration"
    id="school-staff-registration-form"
    className="space-y-6"
    onFailure={({ status }) => status === 429 && onRateLimited()}
  >
    {({ pending }) => (
      <>
        <Alert />
        <FormSection legend={t(".personal")}>
          <Field
            name="last_name"
            label={attribute(".last_name")}
            required
            maxLength={50}
            autoComplete="family-name"
            placeholder={t(".last_name_placeholder")}
          />
          <Field
            name="first_name"
            label={attribute(".first_name")}
            required
            maxLength={80}
            autoComplete="given-name"
            placeholder={t(".first_name_placeholder")}
          />
          <GenderFieldset legend={attribute(".gender")} />
        </FormSection>
        <FormSection legend={t(".contact")}>
          <Field
            name="contact"
            label={attribute(".contact")}
            as="tel"
            required
            maxLength={15}
            inputMode="tel"
            autoComplete="tel"
            placeholder={t(".contact_placeholder")}
            hint={t(".contact_hint")}
          />
        </FormSection>
        <FormSection legend={t(".school")}>
          <Field
            name="school_code"
            label={attribute(".school_code")}
            required
            maxLength={12}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder={t(".school_code_placeholder")}
            hint={t(".school_code_hint")}
            className="font-display tracking-widest uppercase"
          />
        </FormSection>
        <StaffPositionFieldset legend={t(".position")} section />
        <FormSection legend={t(".security")}>
          <Field
            name="pin"
            label={attribute(".pin")}
            as="password"
            reveal
            required
            maxLength={4}
            inputMode="numeric"
            autoComplete="new-password"
            hint={t(".pin_hint")}
          />
          <Field
            name="pin_confirmation"
            label={attribute(".pin_confirmation")}
            as="password"
            reveal
            required
            maxLength={4}
            inputMode="numeric"
            autoComplete="new-password"
          />
        </FormSection>
        <Button type="submit" size="lg" full>
          {pending ? t(".submitting") : t(".submit")}
        </Button>
      </>
    )}
  </ActionForm>
)
