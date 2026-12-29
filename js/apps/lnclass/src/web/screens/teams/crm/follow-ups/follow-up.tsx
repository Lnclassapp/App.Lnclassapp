import { addDays, type CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { FollowUpRow, SchoolFollowUpRow } from "#contracts/teams/crm/follow-ups.ts"
import followUps from "#i18n/generated/teams/crm/follow_ups.ts"
import whatsappDrafts from "#i18n/generated/teams/crm/whatsapp_drafts.ts"
import { l, scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ActionForm } from "#web/components/action-form.tsx"
import { Badge } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"

const t = scope(followUps, "teams.crm.follow_ups.follow_up")
const draft = scope(whatsappDrafts, "teams.crm.whatsapp_drafts")

/** Une relance dans la fiche de l'école, en ligne de tableau ou en carte de téléphone. */
export function FollowUpItem({ row, today }: { row: SchoolFollowUpRow; today: CalendarDate }) {
  return (
    <li id={`school_follow_up_${row.publicId}`} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <Due dueOn={row.dueOn} today={today} />
      </p>
      <p className="text-base text-ink">{row.reason}</p>
      <p className="text-sm text-mute">
        <Assignee name={row.assigneeName} />
      </p>
      <Actions row={row} layout="school" />
    </li>
  )
}

export const FollowUpTableRow = ({ row, today }: { row: FollowUpRow; today: CalendarDate }) => (
  <tr id={`follow_up_row_${row.publicId}`} data-follow-up="" className="border-b border-line">
    <td className="py-3 pr-4">
      <SchoolLink {...row} />
      <p className="text-sm text-mute">{row.drenaName}</p>
    </td>
    <td className="py-3 pr-4">
      <span className="flex flex-wrap items-center gap-2">
        <Due dueOn={row.dueOn} today={today} />
      </span>
    </td>
    <td className="py-3 pr-4">
      <Assignee name={row.assigneeName} />
    </td>
    <td className="py-3 pr-4" data-field="reason">
      {row.reason}
    </td>
    <td className="py-3">
      <Actions row={row} layout="row" />
    </td>
  </tr>
)

export const FollowUpCard = ({ row, today }: { row: FollowUpRow; today: CalendarDate }) => (
  <Card padding="sm" id={`follow_up_card_${row.publicId}`} data-follow-up="">
    <div className="flex flex-col gap-2">
      <p>
        <SchoolLink {...row} />
      </p>
      <p className="text-sm text-mute">{row.drenaName}</p>
      <p className="flex flex-wrap items-center gap-2 text-sm">
        <Due dueOn={row.dueOn} today={today} />
      </p>
      <p className="text-base text-ink">{row.reason}</p>
      <p className="text-sm text-mute">
        <Assignee name={row.assigneeName} />
      </p>
      <Actions row={row} layout="card" />
    </div>
  </Card>
)

/** Le nom de l'école mène au bloc « Suivi » de sa fiche. */
export const SchoolLink = ({ schoolPublicId, schoolName }: { schoolPublicId: string; schoolName: string }) => (
  <A href={`/teams/schools/${schoolPublicId}#school_crm`} className="font-medium text-ink underline-offset-4 hover:underline">
    {schoolName}
  </A>
)

export const dueLabel = (dueOn: CalendarDate, today: CalendarDate): string =>
  dueOn === today ? t(".today") : dueOn === addDays(today, 1) ? t(".tomorrow") : l(dueOn, "short")

const Due = ({ dueOn, today }: { dueOn: CalendarDate; today: CalendarDate }) => (
  <>
    <time dateTime={dueOn}>{dueLabel(dueOn, today)}</time>
    {dueOn < today && (
      <Badge tone="error" size="sm">
        {t(".overdue")}
      </Badge>
    )}
  </>
)

const Assignee = ({ name }: { name: string | null }) => name ?? <span className="text-warning">{t(".unavailable")}</span>

const Actions = ({ row, layout }: { row: SchoolFollowUpRow; layout: "school" | "row" | "card" }) => (
  <div className="flex items-center gap-2">
    <ActionForm action={`/teams/follow-ups/${row.publicId}/completion`} method="patch">
      <Button type="submit" variant="secondary" size="sm">
        {t(".complete")}
      </Button>
    </ActionForm>
    <Dropdown label={t(".more")} id={`follow-up-menu-${layout}-${row.publicId}`} fixed>
      <DropdownItem href={`/teams/follow-ups/${row.publicId}/whatsapp-draft/new`} icon="chat-bubble-left-right" modal>
        {draft(".menu_item")}
      </DropdownItem>
      {row.reassignable && (
        <DropdownItem href={`/teams/follow-ups/${row.publicId}/assignee/edit`} icon="user-plus" modal>
          {t(".reassign")}
        </DropdownItem>
      )}
    </Dropdown>
  </div>
)
