import type { UsageModel } from "#contracts/teams/crm/usages.ts"
import stages from "#i18n/generated/teams/crm/stages.ts"
import { scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { useReloadOnRefresh } from "../follow-ups/school.tsx"

const t = scope(stages, "teams.crm.usages.show")

export function UsageCard({ accountsCount, activeStudentsCount, daysSinceActivity: days, reload }: UsageModel & { reload: () => void }) {
  useReloadOnRefresh(reload)
  const figures = [
    [accountsCount, t(".accounts")],
    [activeStudentsCount, t(".active_students")],
    [days === null ? t(".never") : days === 0 ? t(".today") : t(".days_ago", { count: days }), t(".last_activity")],
  ] as const
  return (
    <Card title={t(".title")} heading="h3">
      <dl className="grid grid-cols-3 gap-4">
        {figures.map(([value, label]) => (
          <div key={label}>
            <dd className="font-display text-2xl">{value}</dd>
            <dt className="text-xs text-mute">{label}</dt>
          </div>
        ))}
      </dl>
    </Card>
  )
}
