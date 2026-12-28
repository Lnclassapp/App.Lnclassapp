import type { ReactNode } from "react"
import staffTexts from "#i18n/generated/shared/school_staff.ts"
import positions from "#i18n/generated/shared/staff_positions.ts"
import { l, type Moment, scope, toDate } from "#i18n/index.ts"
import { useFormField } from "#web/lib/forms.ts"
import { ActionForm } from "./action-form.tsx"
import { Button } from "./button.tsx"
import { Card } from "./card.tsx"
import { Dropdown, DropdownItem } from "./dropdown.tsx"
import { RequiredMark } from "./field.tsx"
import { Icon } from "./icon.tsx"
import { Modal, ModalClose } from "./modal.tsx"
import { EmptyState } from "./states.tsx"

const t = scope(staffTexts, "shared.school_staff")
const position = scope(positions, "shared.staff_positions")

export const STAFF_POSITIONS = ["head", "deputy", "educator", "secretary"] as const
export type StaffPosition = (typeof STAFF_POSITIONS)[number]

/** « Adjoint » se lit selon le type d'établissement ; sans établissement connu, les deux libellés ensemble. */
export function staffPositionLabel(value: StaffPosition, schoolType: string | null = null): string {
  if (value !== "deputy") return position(`.${value}`)
  if (schoolType === null) return position(".deputy_any")
  return position(schoolType === "public" ? ".deputy_public" : ".deputy_private")
}

export type SchoolStaffRow = {
  publicId: string
  name: string
  position: StaffPosition
  joinedVia: "code" | "invitation"
  joinedAt: Moment
  /** Le compte de la personne qui regarde. */
  isViewer: boolean
  /** Le serveur dit si la personne qui regarde peut le retirer. */
  removable: boolean
}
type Props = {
  staff: readonly SchoolStaffRow[]
  byCodeCount: number
  /** Le plafond des comptes créés avec le code (`Staff::CODE_CAP`). */
  codeCap: number
  schoolType: string
  newcomer?: boolean
  removeUrl?: ((publicId: string) => string) | null
  positionUrl?: ((publicId: string) => string) | null
}

/** `shared/_school_staff` : la direction d'un établissement. */
export const SchoolStaff = ({ staff, byCodeCount, codeCap, newcomer = false, ...row }: Props) => (
  <Card id="school_staff" title={t(".title")}>
    <p id="school_staff_places" className="-mt-2 mb-2 text-sm text-mute">
      {t(".subtitle", { used: byCodeCount, cap: codeCap })}
    </p>
    {staff.length === 0 ? (
      <EmptyState title={t(".empty")} icon="user-group" />
    ) : (
      <ul id="school_staff_list" className="divide-y divide-line">
        {staff.map((member) => (
          <Member key={member.publicId} member={member} {...row} />
        ))}
      </ul>
    )}
    {newcomer && (
      <p id="school_staff_newcomer" className="mt-3 text-xs text-mute">
        {t(".newcomer")}
      </p>
    )}
  </Card>
)

const day = (moment: Moment): string => {
  const date = toDate(moment)
  return date.getUTCDate() === 1 ? `1er ${l(date, "%B %Y")}` : l(date.toISOString().slice(0, 10), "long")
}

type MemberProps = { member: SchoolStaffRow } & Pick<Props, "schoolType" | "removeUrl" | "positionUrl">

function Member({ member, schoolType, removeUrl, positionUrl }: MemberProps) {
  const { publicId, name, joinedVia } = member
  const dialog = `remove-staff-${publicId}`
  const removal = member.removable && removeUrl ? removeUrl(publicId) : null
  return (
    <li id={`school_staff_${publicId}`} className="flex min-h-tap items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <p className="truncate font-medium text-ink">
          {name}
          {member.isViewer && <span className="font-normal text-mute"> {t(".you")}</span>}
        </p>
        <p className="text-xs text-mute">
          <span className="font-medium text-ink">{staffPositionLabel(member.position, schoolType)}</span> ·{" "}
          {t(`.joined.${joinedVia}`, { date: day(member.joinedAt) })}
        </p>
      </div>
      {positionUrl || removal ? (
        <Dropdown label={t(".actions", { name })} id={`staff-actions-${publicId}`} fixed>
          {positionUrl && (
            <DropdownItem href={positionUrl(publicId)} modal icon="identification">
              {t(".change_position")}
            </DropdownItem>
          )}
          {positionUrl && removal && <hr className="my-1 border-t border-line" />}
          {removal && (
            <DropdownItem dialog={dialog} icon="user-minus" tone="danger">
              {t(".remove")}
            </DropdownItem>
          )}
        </Dropdown>
      ) : (
        <span className="w-tap" aria-hidden="true" />
      )}
      {removal && (
        <Modal
          id={dialog}
          size="sm"
          title={t(".confirm.title", { name })}
          footer={
            <>
              <ModalClose variant="secondary">{t(".confirm.cancel")}</ModalClose>
              <Button type="submit" variant="danger" icon="user-minus" form={`${dialog}-form`}>
                {t(".confirm.submit")}
              </Button>
            </>
          }
        >
          <p className="text-left text-sm text-mute">{t(".confirm.body")}</p>
          <ActionForm id={`${dialog}-form`} action={removal} method="delete" />
        </Modal>
      )}
    </li>
  )
}

type FieldsetProps = { legend: ReactNode; schoolType?: string | null; required?: boolean; section?: boolean }

/** `shared/_staff_position_fieldset` : la fonction de direction, dans un `ActionForm`. */
export function StaffPositionFieldset({ legend, schoolType = null, required = true, section = false }: FieldsetProps) {
  const field = useFormField("position")
  const errorId = `${field.id}_error`
  return (
    <fieldset id={field.id} className="space-y-1.5" aria-describedby={field.error ? errorId : undefined}>
      <legend
        className={section ? "mb-3 text-xs font-medium tracking-wider text-mute uppercase" : "mb-1.5 block text-sm font-medium text-ink"}
      >
        {legend}
        {required && <RequiredMark />}
      </legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {STAFF_POSITIONS.map((value) => (
          <label
            key={value}
            className="flex min-h-tap cursor-pointer items-center gap-3 rounded-ln border border-line bg-white px-4 py-2 transition has-checked:border-brand has-checked:bg-brand-soft"
          >
            <input
              type="radio"
              id={`${field.id}_${value}`}
              name={field.name}
              value={value}
              defaultChecked={field.value === value}
              required={required}
              className="size-5 shrink-0 accent-brand"
              aria-invalid={field.aria["aria-invalid"]}
            />
            <span className="text-sm font-medium text-ink">{staffPositionLabel(value, schoolType)}</span>
          </label>
        ))}
      </div>
      {field.error && (
        <p id={errorId} role="alert" className="flex items-center gap-1.5 text-sm font-medium text-error">
          <Icon name="exclamation-circle" variant="mini" size="sm" className="shrink-0" />
          {field.error}
        </p>
      )}
    </fieldset>
  )
}
