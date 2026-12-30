import type { SchoolHeaderModel } from "#contracts/teams/schools.ts"
import authored from "#i18n/generated/communication/authored_messages.ts"
import common from "#i18n/generated/shared/common.ts"
import layouts from "#i18n/generated/shared/layouts.ts"
import regenerations from "#i18n/generated/teams/code_regenerations.ts"
import joinRequests from "#i18n/generated/teams/join_requests.ts"
import schools from "#i18n/generated/teams/schools.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Badge } from "#web/components/badge.tsx"
import { CopyButton } from "#web/components/browser-buttons.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import { Icon } from "#web/components/icon.tsx"
import { InfoTip } from "#web/components/info-tip.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { longDay } from "#web/lib/long-day.ts"
import { SCHOOLS_PATH, schoolStatusTone } from "./schools-parts.ts"

const t = scope(schools, "teams.schools.header")
const tCodes = scope(regenerations, "teams.schools.header")
const tNational = scope(joinRequests, "teams.schools.header")
const tCommon = scope(common, "school_types")
const tAnnouncements = scope(authored, "communication.authored_messages")
const tShared = scope(layouts, "shared")

type HeaderProps = { school: SchoolHeaderModel }

/** L'en-tête de la fiche : l'identité de l'établissement, ses gestes, son code et le lien d'invitation de l'équipe. */
export const SchoolHeader = ({ school }: HeaderProps) => (
  <div id="school_header" className="mb-8">
    <Card padding="md">
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <Identity school={school} />
        <Actions school={school} />
      </div>
      <Code school={school} />
    </Card>
  </div>
)

const Identity = ({ school: { name, sigle, status, nationalCode, ...school } }: HeaderProps) => (
  <div className="flex min-w-0 items-start gap-4">
    <span
      className="grid size-14 shrink-0 place-items-center rounded-card bg-ink font-display text-lg font-medium text-white"
      aria-hidden="true"
    >
      {[...(sigle ?? name)].slice(0, 3).join("").toUpperCase()}
    </span>
    <div className="min-w-0">
      <h1 className="font-display text-2xl font-medium tracking-tight text-balance sm:text-3xl">{name}</h1>
      <dl className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-mute">
        {sigle !== null && (
          <div className="flex gap-1">
            <dt>{t(".sigle")}</dt>
            <dd className="font-medium text-ink">{sigle}</dd>
          </div>
        )}
        <div className="flex items-center gap-1">
          <dt>
            <Icon name="map-pin" size="sm" label={t(".drena")} />
          </dt>
          <dd>{school.drenaName}</dd>
        </div>
        {nationalCode !== null && (
          <div id="school_national_code" className="flex gap-1">
            <dt>{tNational(".national_code")}</dt>
            <dd className="font-mono font-medium text-ink">{nationalCode}</dd>
          </div>
        )}
        <div className="flex gap-1">
          <dt className="sr-only">{t(".type")}</dt>
          <dd>{tCommon.dynamic(`.${school.schoolType}`)}</dd>
        </div>
        <div className="flex gap-1">
          <dt className="sr-only">{t(".cycle")}</dt>
          <dd>{t.dynamic(`teams.schools.cycles.${school.cycle}`)}</dd>
        </div>
        <div className="flex gap-1">
          <dt className="sr-only">{t(".status")}</dt>
          <dd className="flex flex-wrap items-center">
            <Badge tone={schoolStatusTone(status)} size="sm" dot>
              {tCommon.dynamic(`school_statuses.${status}`)}
            </Badge>
            <InfoTip label={t(".status")}>{tShared(".info_tips.school_status")}</InfoTip>
          </dd>
        </div>
      </dl>
    </div>
  </div>
)

function Actions({ school: { publicId, name, status, code, canRegenerateCodes } }: HeaderProps) {
  const path = `${SCHOOLS_PATH}/${publicId}`
  const linksPath = `${SCHOOLS_PATH}/code-regenerations/new?${new URLSearchParams({ target: "classroom_links", school: publicId })}`
  // Seul un établissement actif reçoit une classe, une direction ou une annonce.
  const isActive = status === "active"
  return (
    <div className="flex flex-wrap items-center gap-3 lg:shrink-0 lg:flex-nowrap">
      {isActive && (
        <Button href={`${path}/classrooms/new`} icon="plus" modal>
          {t(".add_classroom")}
        </Button>
      )}
      <Dropdown label={t(".actions", { name })} id="school-header-actions" fixed>
        {isActive && (
          <>
            <DropdownItem href={`${path}/staff-invitations/new`} icon="user-plus" modal>
              {t(".invite_staff")}
            </DropdownItem>
            <DropdownItem href={`/announcements/new?${new URLSearchParams({ school: publicId })}`} icon="megaphone">
              {tAnnouncements(".school_entry")}
            </DropdownItem>
          </>
        )}
        <DropdownItem href={`${path}/edit`} icon="pencil-square" modal>
          {t(".edit")}
        </DropdownItem>
        <DropdownItem dialog="regenerate-school-code" icon="arrow-path">
          {t(".regenerate_code")}
        </DropdownItem>
        {canRegenerateCodes && (
          <DropdownItem href={linksPath} icon="link" tone="danger" modal>
            {tCodes(".regenerate_classroom_links")}
          </DropdownItem>
        )}
        {status !== "inactive" && (
          <DropdownItem dialog="deactivate-school-header" icon="no-symbol">
            {t(".deactivate")}
          </DropdownItem>
        )}
      </Dropdown>
      <Confirmation
        id="regenerate-school-code"
        action={`${path}/code`}
        title={t(".regenerate_title", { name })}
        warning={t(".regenerate_warning", { code: code.schoolCode })}
        confirm={t(".confirm_regenerate")}
      />
      {status !== "inactive" && (
        <Confirmation
          id="deactivate-school-header"
          action={`${path}/deactivate`}
          title={t(".deactivate_title", { name })}
          warning={t(".deactivate_warning")}
          confirm={t(".confirm_deactivate")}
        />
      )}
    </div>
  )
}

type ConfirmationProps = { id: string; action: string; title: string; warning: string; confirm: string }
const Confirmation = ({ id, action, title, warning, confirm }: ConfirmationProps) => (
  <Modal
    title={title}
    id={id}
    size="sm"
    footer={
      <>
        <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
        <Button type="submit" form={`${id}-form`}>
          {confirm}
        </Button>
      </>
    }
  >
    <ActionForm action={action} method="patch" id={`${id}-form`}>
      <p className="text-sm text-mute">{warning}</p>
    </ActionForm>
  </Modal>
)

function Code({ school: { status, code } }: HeaderProps) {
  const { inviteUrl, rotatedAt } = code
  const schoolCode = code.schoolCode ?? ""
  return (
    <div id="school_code" className="mt-5 border-t border-line pt-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-1">
            <p id="school_code_label" className="text-xs font-medium tracking-wider text-mute uppercase">
              {t(".school_code")}
            </p>
            <InfoTip label={t(".school_code")}>{t(".school_code_tip")}</InfoTip>
          </div>
          {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: comme dans Rails, le code garde son libellé */}
          <span
            id="school_code_value"
            aria-labelledby="school_code_label"
            className="font-mono text-2xl font-medium tracking-widest text-ink"
          >
            {schoolCode}
          </span>
          {/* La date du dernier changement explique un code périmé. */}
          {rotatedAt !== null && (
            <p id="school_code_rotated_at" className="mt-1 text-xs text-mute">
              {tCodes(".school_code_rotated_at", { date: longDay(rotatedAt) })}
            </p>
          )}
          <p className="mt-1 text-sm text-mute">{t(".school_code_hint")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <CopyButton text={schoolCode} aria-label={t(".copy_code_label", { code: schoolCode })} copied={tShared(".clipboard.copied_code")}>
            {t(".copy_code")}
          </CopyButton>
          <CopyButton text={inviteUrl} aria-label={t(".copy_link_label")} icon="link" copied={tShared(".clipboard.copied_link")}>
            {t(".copy_link")}
          </CopyButton>
        </div>
      </div>
      <p className="mt-4 flex flex-col gap-1">
        <span id="school_invite_link_label" className="text-xs font-medium tracking-wider text-mute uppercase">
          {t(".invite_link")}
        </span>
        <a
          href={inviteUrl}
          id="school_code_link"
          aria-labelledby="school_invite_link_label"
          className="text-sm font-medium break-all text-brand-strong underline-offset-4 hover:underline"
        >
          {inviteUrl}
        </a>
      </p>
      {status !== "active" && (
        <p className="mt-2 flex items-start gap-1.5 text-sm font-medium text-warning">
          <Icon name="exclamation-triangle" variant="mini" size="sm" className="mt-0.5" />
          {t(".school_code_inactive")}
        </p>
      )}
    </div>
  )
}
