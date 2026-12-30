import type { SubscriptionRelayPoint } from "#contracts/billing/subscriptions.ts"
import subscriptions from "#i18n/generated/billing/subscriptions.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Card } from "#web/components/card.tsx"
import { Icon } from "#web/components/icon.tsx"
import { EmptyState } from "#web/components/states.tsx"

const t = scope(subscriptions, "billing.subscriptions.where_to_buy")
const team = scope(subscriptions, "billing")
/** Le numéro ne se coupe pas en bout de ligne. */
const NUMBER = team(".team_whatsapp").replace(/\s/g, "\u00a0")

/** Les points relais de l'école, ou le WhatsApp de l'équipe s'il n'y en a pas. */
export const WhereToBuy = ({ relayPoints }: { relayPoints: readonly SubscriptionRelayPoint[] }) => (
  <Card title={t(".title")}>
    {relayPoints.length === 0 ? (
      <EmptyState
        title={t(".empty.title")}
        description={t(".empty.description", { number: NUMBER })}
        icon="chat-bubble-left-right"
        action={{ label: t(".empty.action"), href: team(".team_whatsapp_url"), variant: "primary" }}
      />
    ) : (
      <ul className="divide-y divide-line">
        {relayPoints.map(({ name, location, phone }) => (
          <li key={`${name} ${phone}`} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0">
            <span className="font-medium text-ink">{name}</span>
            <span className="text-sm text-mute">{location}</span>
            <A href={`tel:${phone}`} className="inline-flex min-h-tap items-center gap-2 whitespace-nowrap text-brand-strong">
              <Icon name="phone" size="sm" />
              {phone}
            </A>
          </li>
        ))}
      </ul>
    )}
  </Card>
)
