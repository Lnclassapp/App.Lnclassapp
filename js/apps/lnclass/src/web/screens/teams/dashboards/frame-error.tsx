import dashboard from "#i18n/generated/analytics/dashboard.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { useMaybeRouter } from "#web/lib/navigation-hooks.ts"

const t = scope(dashboard, "analytics.dashboard.error")

/** Remplace les cartes en échec, sans couleur d'urgence ; « Réessayer » rouvre la même adresse. */
export function FrameError() {
  const location = useMaybeRouter()?.state.location
  return (
    <div role="alert" className="rounded-card border border-line bg-mist p-5 text-center">
      <p className="text-sm text-ink">{t(".message")}</p>
      <p className="mt-3">
        <A
          href={`${location?.pathname ?? ""}${location?.searchStr ?? ""}`}
          className="inline-flex min-h-tap min-w-tap items-center justify-center rounded-ln px-4 text-sm font-medium text-brand-strong underline focus-visible:outline-2 focus-visible:outline-brand"
        >
          {t(".retry")}
        </A>
      </p>
    </div>
  )
}
