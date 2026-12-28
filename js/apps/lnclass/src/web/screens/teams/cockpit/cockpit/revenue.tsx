import cockpit from "#i18n/generated/teams/cockpit/cockpit.ts"
import { scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { cockpitNumber } from "../../cockpit-helper.ts"

const t = scope(cockpit, "teams.cockpit.cockpit.revenue")

/** La bêta ne vend pas : seules les cartes activées sont dites, « — » sans carte. */
export const Revenue = ({ cards }: { cards: number }) => (
  <Card title={t(".title")} subtitle={t(".note")} data-revenue="true">
    <p className="flex items-center justify-between gap-3 text-sm text-ink">
      <span>{t(".cards")}</span>
      <span data-value="" className="tabular-nums">
        {cockpitNumber(cards > 0 ? cards : null)}
      </span>
    </p>
  </Card>
)
