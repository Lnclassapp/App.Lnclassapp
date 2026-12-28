import { useState } from "react"
import type { CreatedInvitation } from "#contracts/teams/invitations.ts"
import texts from "#i18n/generated/teams/invitations.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { Button } from "#web/components/button.tsx"
import { Field, FieldError, RequiredMark } from "#web/components/field.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useFormField } from "#web/lib/forms.ts"
import { InvitationLink } from "./created-part.tsx"

const t = scope(texts, "teams.invitations.new")
const attribute = scope(texts, "activemodel.attributes.dtos/identity/team_invitation_input")
const teamRoles = scope(texts, "teams.invitations.team_roles")
const hints = scope(texts, "teams.invitations.team_role_hints")
const TEAM_ROLES = ["admin", "content", "field"] as const

/** « Inviter un membre de l'équipe » ; acceptée, la fenêtre montre le lien à transmettre, gardé dans son seul état. */
export function NewInvitation() {
  const [created, setCreated] = useState<CreatedInvitation | null>(null)
  const showLink = ({ contact, teamRole, url }: CreatedInvitation) => {
    setCreated({ contact, teamRole, url })
    return false
  }
  return (
    <Shell title={t(".title")}>
      {created ? (
        <InvitationLink {...created} />
      ) : (
        <Modal
          id="invitation-modal"
          open
          title={t(".title")}
          documentTitle={t(".title")}
          footer={
            <>
              <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
              <Button type="submit" form="invitation-form" icon="paper-airplane">
                {t(".submit")}
              </Button>
            </>
          }
        >
          <p className="mb-5 text-sm text-mute">{t(".intro")}</p>
          <ActionForm<CreatedInvitation>
            action="/teams/invitations"
            scope="invitation"
            id="invitation-form"
            className="space-y-5"
            onSuccess={showLink}
          >
            <Alert />
            <Field
              name="contact"
              label={attribute(".contact")}
              as="tel"
              required
              maxLength={15}
              inputMode="tel"
              autoComplete="off"
              autofocus
              placeholder={t(".contact_placeholder")}
              hint={t(".contact_hint")}
            />
            <TeamRoleFieldset />
          </ActionForm>
        </Modal>
      )}
    </Shell>
  )
}

function TeamRoleFieldset() {
  const field = useFormField("team_role")
  const errorId = `${field.id}_error`
  return (
    <fieldset className="space-y-1.5" aria-describedby={field.error ? errorId : undefined}>
      <legend className="mb-1.5 block text-sm font-medium text-ink">
        {attribute(".team_role")}
        <RequiredMark />
      </legend>
      <div className="space-y-3">
        {TEAM_ROLES.map((role) => (
          <label
            key={role}
            className="flex min-h-tap cursor-pointer items-start gap-3 rounded-ln border border-line bg-white px-4 py-3 transition has-checked:border-brand has-checked:bg-brand-soft"
          >
            <input
              type="radio"
              id={`${field.id}_${role}`}
              name={field.name}
              value={role}
              required
              className="mt-0.5 size-5 shrink-0 accent-brand"
              aria-invalid={field.aria["aria-invalid"]}
            />
            <span>
              <span className="block text-sm font-medium text-ink">{teamRoles(`.${role}`)}</span>
              <span className="block text-sm text-mute">{hints(`.${role}`)}</span>
            </span>
          </label>
        ))}
      </div>
      {field.error && <FieldError id={errorId}>{field.error}</FieldError>}
    </fieldset>
  )
}
