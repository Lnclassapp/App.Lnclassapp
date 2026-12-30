import type { AnnouncementDrawing } from "#contracts/communication/inboxes.ts"
import type { TeamIllustration } from "#contracts/teams/announcement-illustrations.ts"
import texts from "#i18n/generated/teams/announcement_illustrations.ts"
import { l, scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Badge } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { cx } from "#web/lib/cx.ts"
import { announcementIllustration } from "../../communication/illustrations-helper.ts"

const t = scope(texts, "teams.announcement_illustrations.illustration")
const formats = scope(texts, "teams.announcement_illustrations.formats")
export const ILLUSTRATIONS_PATH = "/teams/announcement-illustrations"

/** Le dessin aux thèmes Ciel, Mangue et Nuit ; ciel : au téléphone, le premier seul, pour que le nom reste lisible. */
export const Previews = ({ drawing, ciel = false }: { drawing: AnnouncementDrawing; ciel?: boolean }) =>
  ["ciel", "mangue", "nuit"].map((theme) => (
    <span
      key={theme}
      className={cx("rounded-ln bg-brand-soft p-1", ciel && theme !== "ciel" && "hidden sm:block")}
      data-announcement-theme={theme}
    >
      {announcementIllustration(drawing, { className: "size-12" })}
    </span>
  ))

/** `teams/announcement_illustrations/_illustration` : une illustration de l'équipe, « Retirée » ou avec son menu. */
export function IllustrationRow({ illustration }: { illustration: TeamIllustration }) {
  const { publicId, name, addedAt, retired } = illustration
  const date = l(addedAt, l(addedAt, "%-d") === "1" ? formats(".first_day") : formats(".day"))
  return (
    <li id={`illustration_${publicId}`} className="flex items-center gap-3 rounded-ln border border-line p-3">
      <div className="flex shrink-0 gap-1">
        <Previews drawing={illustration} ciel />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{name}</p>
        <p className="flex flex-wrap items-center gap-2 text-xs text-mute">
          <span>{t(".added_on", { date })}</span>
          {retired && <Badge size="sm">{t(".retired")}</Badge>}
        </p>
      </div>
      {!retired && (
        <div className="shrink-0">
          <Dropdown label={t(".actions", { name })} id={`illustration-actions-${publicId}`}>
            <DropdownItem href={`${ILLUSTRATIONS_PATH}/${publicId}/edit`} icon="pencil-square">
              {t(".rename")}
            </DropdownItem>
            <DropdownItem dialog={`retire-illustration-${publicId}`} icon="archive-box-x-mark" tone="danger">
              {t(".retire")}
            </DropdownItem>
          </Dropdown>
          <Modal
            id={`retire-illustration-${publicId}`}
            title={t(".retire_title")}
            size="sm"
            footer={
              <>
                <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
                <Button type="submit" variant="danger" form={`retire-illustration-form-${publicId}`}>
                  {t(".confirm")}
                </Button>
              </>
            }
          >
            <ActionForm action={`${ILLUSTRATIONS_PATH}/${publicId}/retirement`} id={`retire-illustration-form-${publicId}`}>
              <p className="text-sm text-mute">{t(".retire_body")}</p>
            </ActionForm>
          </Modal>
        </div>
      )}
    </li>
  )
}
