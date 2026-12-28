import type { ClassroomLinkModel } from "#contracts/classroom/classroom-links.ts"
import classrooms from "#i18n/generated/classroom/classrooms.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { CopyButton } from "#web/components/browser-buttons.tsx"
import { Button } from "#web/components/button.tsx"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { ClassJoinQr } from "#web/screens/classroom/join-qr-helper.ts"
import { useShareEvent } from "#web/screens/classroom/use-share-event.ts"
import { OutboundButton } from "#web/screens/share-helper.ts"

const t = scope(classrooms, "classroom.classrooms.link")
/** La fenêtre « Changer le lien », ouverte par le menu du bloc ou par celui de l'en-tête. */
export const CHANGE_LINK_DIALOG = "change-classroom-link"

type LinkProps = {
  classroom: ClassroomLinkModel
  /** false : classe sans élève, « Changer le lien » est dans le menu ⋮ de l'en-tête (un seul menu à l'écran) ; sa fenêtre reste ici. */
  menu?: boolean
}

/** Le bloc « Inscrire vos élèves » : le code, WhatsApp, le lien, le QR et son affiche. La page relue porte le nouveau lien. */
export function Link({ classroom, menu = true }: LinkProps) {
  const { publicId, name, joinUrl, joinCode } = classroom
  const share = useShareEvent("classroom")
  return (
    <div id="classroom_link" className="rounded-card border border-line bg-white p-4 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <p id="classroom_link_label" className="font-display text-lg font-medium text-ink">
          {t(".label")}
        </p>
        {menu && (
          <div className="-my-2 -mr-2">
            <Dropdown label={t(".more_label")} id="classroom-link-menu">
              <DropdownItem dialog={CHANGE_LINK_DIALOG} icon="arrow-path">
                {t(".change")}
              </DropdownItem>
            </Dropdown>
          </div>
        )}
      </div>
      <p className="mt-1 text-sm text-mute">{t(".hint")}</p>
      {joinCode && (
        <div
          id="classroom_code"
          className="mt-3 flex items-center justify-between gap-3 rounded-ln border border-dashed border-line-strong p-3"
        >
          <div className="min-w-0">
            <p className="text-xs text-mute">{t(".code_label")}</p>
            <p className="font-mono text-base font-medium tracking-widest text-ink select-all">{joinCode}</p>
          </div>
          <CopyButton
            text={joinCode.replaceAll(" ", "")}
            aria-label={t(".copy_code_label")}
            icon="clipboard-document"
            copied={t(".code_copied")}
            onCopied={share.copied}
            size="md"
          >
            {t(".copy_code")}
          </CopyButton>
        </div>
      )}
      {/* biome-ignore lint/a11y/useSemanticElements: même groupe que la vue Rails */}
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-labelledby="classroom_link_label">
        <OutboundButton path={`/classrooms/${publicId}/link-shares`} id="classroom_whatsapp_share">
          {t(".whatsapp")}
        </OutboundButton>
        <CopyButton text={joinUrl} aria-label={t(".copy_label")} icon="link" copied={t(".copied")} onCopied={share.copied} size="md">
          {t(".copy")}
        </CopyButton>
        <div className="contents" ref={share.qrArea}>
          <Modal
            title={t(".qr_title", { classroom: name })}
            id="classroom-qr"
            size="sm"
            trigger={t(".qr")}
            triggerVariant="secondary"
            triggerIcon="qr-code"
            footer={
              <>
                <Button href={`/classrooms/${publicId}/poster`} target="_blank" rel="noopener" icon="printer" variant="primary">
                  {t(".poster")}
                </Button>
                <ModalClose variant="secondary">{t(".close")}</ModalClose>
              </>
            }
          >
            <div className="space-y-4 text-center">
              <figure
                id="classroom_qr"
                className="mx-auto aspect-square w-full max-w-72"
                role="img"
                aria-label={t(".qr_label", { classroom: name })}
              >
                <ClassJoinQr joinUrl={joinUrl} />
              </figure>
              <p className="text-center text-sm text-mute">{t(".qr_hint")}</p>
            </div>
          </Modal>
        </div>
      </div>
      <Modal
        title={t(".change_title")}
        id={CHANGE_LINK_DIALOG}
        size="sm"
        footer={
          <>
            <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
            <Button type="submit" form={`${CHANGE_LINK_DIALOG}-form`}>
              {t(".change")}
            </Button>
          </>
        }
      >
        <ActionForm action={`/classrooms/${publicId}/link`} method="patch" id={`${CHANGE_LINK_DIALOG}-form`}>
          <p className="text-sm text-mute">{t(".change_warning")}</p>
        </ActionForm>
      </Modal>
    </div>
  )
}
