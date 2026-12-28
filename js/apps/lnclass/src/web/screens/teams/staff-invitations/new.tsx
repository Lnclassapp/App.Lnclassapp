import { useState } from "react"
import type { NewStaffInvitationModel, StaffInvitationCreated } from "#contracts/teams/staff-invitations.ts"
import texts from "#i18n/generated/teams/staff_invitations.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Alert } from "#web/components/alert.tsx"
import { Button } from "#web/components/button.tsx"
import { Field } from "#web/components/field.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { StaffPositionFieldset } from "#web/components/school-staff.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { StaffInvitationLink } from "./created.tsx"

const t = scope(texts, "teams.staff_invitations.new")
const attribute = scope(texts, "activemodel.attributes.dtos/identity/school_staff_invitation_input")

/** « Inviter la direction » d'un établissement ; acceptée, la fenêtre montre le lien à transmettre. */
export function NewStaffInvitation({ schoolPublicId, schoolName, schoolType }: NewStaffInvitationModel) {
  const [created, setCreated] = useState<StaffInvitationCreated["created"] | null>(null)
  const showLink = (reply: StaffInvitationCreated) => {
    setCreated(reply.created)
    return false
  }
  return (
    <Shell title={t(".title")}>
      {created ? (
        <StaffInvitationLink {...created} />
      ) : (
        <Modal
          id="staff-invitation-modal"
          open
          title={t(".title")}
          documentTitle={t(".title")}
          footer={
            <>
              <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
              <Button type="submit" form="staff-invitation-form" icon="paper-airplane">
                {t(".submit")}
              </Button>
            </>
          }
        >
          <p className="mb-5 text-sm text-mute">{t(".intro", { school: schoolName })}</p>
          <ActionForm<StaffInvitationCreated>
            id="staff-invitation-form"
            action={`/teams/schools/${schoolPublicId}/staff-invitations`}
            scope="invitation"
            className="space-y-5"
            onSuccess={showLink}
          >
            {({ errors }) => (
              <>
                <Alert messages={[...(errors["school"] ?? []), ...(errors["base"] ?? [])]} />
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
                <StaffPositionFieldset legend={t(".position")} schoolType={schoolType} />
              </>
            )}
          </ActionForm>
        </Modal>
      )}
    </Shell>
  )
}
