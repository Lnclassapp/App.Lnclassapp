import access from "#i18n/generated/billing/access.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Icon } from "#web/components/icon.tsx"
import { cx } from "#web/lib/cx.ts"

const t = scope(access, "billing.subscriptions.home_notice")

/** Les derniers jours gratuits passent en alerte. */
const LAST_DAYS = 3

export type HomeNoticeProps = {
  /** `null` : l'acteur n'est pas un élève. */
  access: { status: "beta" | "free" | "subscribed" | "blocked"; daysLeft: number | null } | null
}

/** Le bandeau d'abonnement de l'accueil de l'élève : rien pour un abonné ni pendant la bêta. */
export function HomeNotice({ access }: HomeNoticeProps) {
  if (!access || (access.status !== "free" && access.status !== "blocked")) return null
  const blocked = access.status === "blocked"
  const daysLeft = access.daysLeft ?? 0
  const urgent = blocked || daysLeft <= LAST_DAYS
  return (
    <section aria-label={t(".label")}>
      <p
        className={cx(
          "flex items-center gap-3 rounded-ln px-4 py-3 text-sm",
          urgent ? "bg-warning-soft text-warning" : "bg-info-soft text-info",
        )}
      >
        <Icon name="gift" size="sm" />
        <span className="min-w-0 flex-1">{blocked ? t(".blocked") : t(urgent ? ".last_days" : ".free", { count: daysLeft })}</span>
        <A href="/abonnement" className="shrink-0 font-medium underline">
          {t(urgent ? ".subscribe_link" : ".free_link")}
        </A>
      </p>
    </section>
  )
}
