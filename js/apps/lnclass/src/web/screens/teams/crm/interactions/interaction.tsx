import type { InteractionRow } from "#contracts/teams/crm/interactions.ts"
import common from "#i18n/generated/teams/crm/common.ts"
import interactions from "#i18n/generated/teams/crm/interactions.ts"
import { l, scope, timeAgoInWords } from "#i18n/index.ts"
import { Badge, type BadgeTone } from "#web/components/badge.tsx"
import { Icon, type IconName } from "#web/components/icon.tsx"

const t = scope(interactions, "teams.crm.interactions.interaction")
const label = scope(common, "teams.crm.common")
const ICONS: Record<InteractionRow["kind"], IconName> = {
  call: "phone",
  whatsapp: "chat-bubble-left-right",
  visit: "map-pin",
  demo: "presentation-chart-bar",
  other: "ellipsis-horizontal",
}
const TONES: Record<InteractionRow["outcome"], BadgeTone> = { positive: "success", neutral: "neutral", negative: "error" }

export const InteractionItem = ({ interaction }: { interaction: InteractionRow }) => (
  <li className="py-4">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="inline-flex items-center gap-1.5 font-medium text-ink">
        <Icon name={ICONS[interaction.kind]} variant="mini" size="sm" />
        {label(`.interaction_kinds.${interaction.kind}`)}
      </span>
      <Badge tone={TONES[interaction.outcome]} size="sm">
        {label(`.outcomes.${interaction.outcome}`)}
      </Badge>
      {interaction.isDictated && (
        <Badge tone="team" size="sm">
          {t(".dictated")}
        </Badge>
      )}
      <span className="text-mute">
        {`${interaction.authorName ?? t(".former_member")} · `}
        <time dateTime={interaction.occurredAt} title={l(interaction.occurredAt, "long")}>
          {t(".ago", { time: timeAgoInWords(interaction.occurredAt) })}
        </time>
      </span>
    </div>
    {interaction.contactName && <p className="mt-1 text-sm text-mute">{t(".with", { name: interaction.contactName })}</p>}
    {interaction.nextStep && <p className="mt-1 text-sm font-medium text-ink">{interaction.nextStep}</p>}
    {interaction.note && <p className="mt-1 text-sm whitespace-pre-line text-ink">{interaction.note}</p>}
  </li>
)
