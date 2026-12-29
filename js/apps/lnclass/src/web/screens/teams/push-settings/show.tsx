import { useState } from "react"
import type { PushMotiveSettingReply } from "#contracts/teams/push-motive-settings.ts"
import type { PushSettingsModel } from "#contracts/teams/push-settings.ts"
import texts from "#i18n/generated/teams/push_settings.ts"
import { scope } from "#i18n/index.ts"
import { PageHeader } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useMaybeRouter } from "#web/lib/navigation-hooks.ts"
import { PushBanner } from "./banner.tsx"
import { PushHistory } from "./history.tsx"
import { PushModes } from "./modes.tsx"

const t = scope(texts, "teams.push_settings.show")

/** `teams/push_settings/show` : la page « Notifications » de l'équipe. */
export function PushSettings({ model }: { model: PushSettingsModel }) {
  const router = useMaybeRouter()
  // Le modèle lu, corrigé sur place par chaque réponse jusqu'à la lecture suivante.
  const [state, setState] = useState({ served: model, page: model })
  const latest = state.served === model ? state : { served: model, page: model }
  if (latest !== state) setState(latest)
  const { modes, history, canManage, switchOn, configured } = latest.page

  const replace = ({ mode, history: read }: Partial<PushMotiveSettingReply>) => {
    router?.clearCache()
    setState(({ served, page }) => ({
      served,
      page: {
        ...page,
        modes: page.modes.map((current) => (current.motive === mode?.motive ? mode : current)),
        history: read ?? page.history,
      },
    }))
  }
  return (
    <Shell title={t(".title")} navKey="push_settings">
      <PageHeader title={t(".title")} subtitle={t(".subtitle")} />
      <div className="grid max-w-3xl grid-cols-1 gap-5">
        <PushBanner switchOn={switchOn} configured={configured} modes={modes} />
        <PushModes modes={modes} canManage={canManage} onReply={replace} />
        <PushHistory history={history} />
      </div>
    </Shell>
  )
}
