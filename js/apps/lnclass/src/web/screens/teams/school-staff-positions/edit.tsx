import type { EditStaffPositionModel } from "#contracts/teams/school-staff-positions.ts"
import texts from "#i18n/generated/teams/school_staff.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { StaffPositionFieldset } from "#web/components/school-staff.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useFrame } from "#web/lib/frame.ts"

const t = scope(texts, "teams.school_staff_positions.edit")

/** « Changer la fonction » d'une direction : en fenêtre depuis le menu ⋮ de sa ligne, en page à son adresse. */
export function EditStaffPosition({ schoolPublicId, schoolType, publicId, displayName, position }: EditStaffPositionModel) {
  const isPage = useFrame() === null
  const title = t(".title", { name: displayName })
  const school = `/teams/schools/${schoolPublicId}`
  return (
    <Shell title={title}>
      {isPage && (
        <A
          href={school}
          id="back-to-school"
          className="mb-4 inline-flex min-h-tap items-center text-sm font-medium text-brand-strong underline-offset-4 hover:underline"
        >
          {t(".back")}
        </A>
      )}
      <Modal
        id="staff-position-modal"
        open
        home={`/teams/schools/${schoolPublicId}`}
        size="sm"
        title={title}
        footer={
          <>
            <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
            <Button type="submit" form="staff-position-form" data-submits-with={t(".submitting")}>
              {t(".submit")}
            </Button>
          </>
        }
      >
        <ActionForm
          id="staff-position-form"
          action={`${school}/staff/${publicId}/position`}
          method="patch"
          scope="staff_position"
          values={{ position }}
          className="text-left"
        >
          <StaffPositionFieldset legend={t(".legend")} schoolType={schoolType} />
        </ActionForm>
      </Modal>
    </Shell>
  )
}
