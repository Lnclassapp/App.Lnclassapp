import type { FollowUpReason } from "@lnclass/domain/crm/entities/follow-up-signals"
import { isBlank } from "@lnclass/domain/shared/natural-key"
import type { SignalRow } from "#contracts/teams/crm/follow-ups.ts"
import signals from "#i18n/generated/teams/crm/signals.ts"
import { scope } from "#i18n/index.ts"
import { Badge, type BadgeTone } from "#web/components/badge.tsx"
import { Card } from "#web/components/card.tsx"
import { SchoolLink } from "./follow-up.tsx"

const t = scope(signals, "teams.crm.signals")
export const REASON_TONES: Readonly<Record<FollowUpReason, BadgeTone>> = {
  overdue: "error",
  usage_lost: "warning",
  demo_stalled: "info",
  registered_idle: "brand",
}

/** Une école à relancer et ses raisons ; `owner` : la colonne du responsable, avec « Toutes les écoles ». */
export const SignalTableRow = ({ row, owner }: { row: SignalRow; owner: boolean }) => (
  <tr id={`signal_row_${row.schoolPublicId}`} className="border-b border-line">
    <td className="py-3 pr-4">
      <SchoolLink {...row} />
      <p className="text-sm text-mute">{row.drenaName}</p>
    </td>
    {owner && <td className="py-3 pr-4">{ownerName(row)}</td>}
    <td className="py-3">
      <span className="flex flex-wrap items-center gap-2">
        <Reasons {...row} />
      </span>
    </td>
  </tr>
)

export const SignalCard = ({ row, owner }: { row: SignalRow; owner: boolean }) => (
  <Card padding="sm" id={`signal_card_${row.schoolPublicId}`}>
    <div className="flex flex-col gap-2">
      <p>
        <SchoolLink {...row} />
      </p>
      <p className="text-sm text-mute">{row.drenaName}</p>
      {owner && <p className="text-sm text-mute">{ownerName(row)}</p>}
      <p className="flex flex-wrap items-center gap-2">
        <Reasons {...row} />
      </p>
    </div>
  </Card>
)

const ownerName = ({ ownerName: name = null }: SignalRow): string => (name === null || isBlank(name) ? t(".no_owner") : name)

const Reasons = ({ reasons }: SignalRow) =>
  reasons.map((reason) => (
    <Badge key={reason} tone={REASON_TONES[reason]} size="sm">
      {t(`.reasons.${reason}`)}
    </Badge>
  ))
