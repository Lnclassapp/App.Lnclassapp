import { Offer } from "@lnclass/domain/billing/entities/offer"
import type { AccessModel } from "#contracts/billing/subscriptions.ts"
import subscriptions from "#i18n/generated/billing/subscriptions.ts"
import { l, scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { Icon, type IconName } from "#web/components/icon.tsx"
import { cx } from "#web/lib/cx.ts"

const t = scope(subscriptions, "billing.subscriptions.status")
const price = scope(subscriptions, "billing")(".price")

type Banner = { icon: IconName; tone: string; title: string; text: string }

function bannerOf({ status, daysLeft, subscribedUntil }: AccessModel): Banner {
  const offer = { price, date: l(Offer.VALID_UNTIL, "long").trim() }
  switch (status) {
    case "beta":
      return { icon: "gift", tone: "bg-success-soft text-success", title: t(".beta.title"), text: t(".beta.text") }
    case "free":
      return {
        icon: "gift",
        tone: "bg-info-soft text-info",
        title: t(".free.title", { count: daysLeft ?? 0 }),
        text: t(".free.text", offer),
      }
    case "blocked":
      return { icon: "lock-closed", tone: "bg-warning-soft text-warning", title: t(".blocked.title"), text: t(".blocked.text", offer) }
    case "subscribed":
      return {
        icon: "check-badge",
        tone: "bg-success-soft text-success",
        title: t(".subscribed.title"),
        text: t(".subscribed.text", { date: l(subscribedUntil ?? Offer.VALID_UNTIL, "long").trim() }),
      }
  }
}

/** Où en est l'accès de l'élève : bêta, jours gratuits, bloqué ou abonné. */
export function Status({ access }: { access: AccessModel }) {
  const { icon, tone, title, text } = bannerOf(access)
  return (
    <Card>
      <div className="flex items-start gap-4">
        <span className={cx("grid size-12 shrink-0 place-items-center rounded-full", tone)}>
          <Icon name={icon} size="lg" />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-xl leading-tight font-medium text-ink">{title}</h2>
          <p className="mt-1 text-mute">{text}</p>
        </div>
      </div>
    </Card>
  )
}
