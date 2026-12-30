import { useState } from "react"
import type { InvitationFormModel, InvitationModel } from "#contracts/identity/invitations.ts"
import texts from "#i18n/generated/identity/invitations.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Field } from "#web/components/field.tsx"
import { Icon } from "#web/components/icon.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { GenderFieldset } from "../gender-fieldset.tsx"
import { FormSection, WelcomeFrame } from "../welcome-frame.tsx"

const t = scope(texts, "identity.invitations.show")
const attribute = scope(texts, "activemodel.attributes.dtos/identity/invitation_acceptance_input")

const isExpired = (body: unknown): boolean => typeof body === "object" && body !== null && "expired" in body

/** Le lien d'invitation : une personne de l'équipe ou de la direction crée son compte. */
export function Invitation({ token, invitation }: { token: string; invitation: InvitationModel }) {
  const [refused, setRefused] = useState(false)
  // Le lien a pu expirer, ou servir, pendant la saisie.
  const open = refused || "expired" in invitation ? null : invitation
  const variant = open?.schoolName ? "school_staff" : "team"
  return (
    <WelcomeFrame
      title={t(".page_title")}
      logoLabel={t(".logo_home")}
      welcome={t(`.${variant}.welcome`)}
      hint={t(`.${variant}.welcome_hint`)}
      tone="bg-brand-soft"
    >
      {open ? (
        <Card padding="lg">
          <div className="mb-8 text-center">
            <h2 className="font-display text-xl font-medium text-ink">{t(`.${variant}.title`)}</h2>
            <p className="mt-1 text-sm text-mute">{t(".subtitle")}</p>
          </div>
          <AcceptanceForm token={token} invitation={open} onExpired={() => setRefused(true)} />
        </Card>
      ) : (
        <div id="invitation-expired" role="alert">
          <EmptyState title={t(".expired_title")} description={t(".expired_description")} icon="clock">
            <Button href="/login" variant="secondary">
              {t(".sign_in")}
            </Button>
          </EmptyState>
        </div>
      )}
    </WelcomeFrame>
  )
}

type FormProps = { token: string; invitation: InvitationFormModel; onExpired: () => void }

function AcceptanceForm({ token, invitation: { schoolName, errors: atOpening }, onExpired }: FormProps) {
  return (
    <ActionForm
      action={`/invitations/${encodeURIComponent(token)}`}
      scope="invitation"
      id="invitation-acceptance-form"
      className="space-y-6"
      onFailure={({ data }) => isExpired(data) && onExpired()}
    >
      {({ errors, pending }) => (
        <>
          <Alert messages={Object.keys(errors).length === 0 ? atOpening?.base : undefined} />
          <FormSection legend={t(".identity")}>
            <Field
              name="last_name"
              label={attribute(".last_name")}
              required
              maxLength={50}
              autoComplete="family-name"
              autofocus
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
          <p className="flex items-start gap-2 rounded-ln bg-info-soft px-4 py-3 text-sm text-ink">
            <Icon name={schoolName ? "building-library" : "shield-check"} variant="mini" size="sm" className="mt-0.5 shrink-0 text-info" />
            {schoolName ? t(".school_staff.joining", { school: schoolName }) : t(".team.second_factor")}
          </p>
          <Button type="submit" size="lg" full>
            {pending ? t(".submitting") : t(".submit")}
          </Button>
        </>
      )}
    </ActionForm>
  )
}
