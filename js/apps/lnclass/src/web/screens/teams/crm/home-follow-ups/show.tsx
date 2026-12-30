import type { HomeFollowUpsModel } from "#contracts/teams/crm/home-follow-ups.ts"
import signals from "#i18n/generated/teams/crm/signals.ts"
import { scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { Card } from "#web/components/card.tsx"
import { Icon } from "#web/components/icon.tsx"
import { REASON_TONES } from "../follow-ups/signal-row.tsx"

const t = scope(signals, "teams.crm.home_follow_ups.show")
const reasonLabel = scope(signals, "teams.crm.signals.reasons")

/** « À relancer » de l'accueil : le nombre de mes écoles, les trois premières avec leur première raison, un lien unique. */
export function HomeFollowUps({ count, rows }: HomeFollowUpsModel) {
  if (count === 0) {
    return (
      <Card title={t(".title")} icon="bell-alert" className="mb-5">
        <p className="flex items-center gap-2 text-sm text-mute">
          <Icon name="check-circle" variant="mini" className="text-success" />
          {t(".empty")}
        </p>
      </Card>
    )
  }
  return (
    <Card title={t(".title")} icon="bell-alert" href="/teams/follow-ups" className="mb-5">
      <p data-count="" className="font-display text-3xl text-ink">
        {count}
      </p>
      <ul className="mt-2 space-y-2">
        {rows.map(({ schoolName, reason }, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: deux écoles peuvent porter le même nom, la carte n'a pas d'autre identifiant
          <li key={index} className="flex flex-wrap items-center gap-2 text-sm text-ink">
            {schoolName}
            <Badge tone={REASON_TONES[reason]} size="sm">
              {reasonLabel(`.${reason}`)}
            </Badge>
          </li>
        ))}
      </ul>
      {count > rows.length && <p className="mt-2 text-sm text-mute">{t(".more", { count: count - rows.length })}</p>}
      <p className="mt-3 text-sm font-medium text-ink">{t(".see_all")}</p>
    </Card>
  )
}
