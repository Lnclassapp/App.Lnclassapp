import type { ComponentProps } from "react"
import type { PushModeModel } from "#contracts/teams/push-settings.ts"
import texts from "#i18n/generated/teams/push_settings.ts"
import { scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"
import { PushMode } from "./mode.tsx"

const t = scope(texts, "teams.push_settings.modes")
type ModesProps = { modes: readonly PushModeModel[] } & Omit<ComponentProps<typeof PushMode>, "mode">

/** `teams/push_settings/_modes` : une ligne par motif, dans l'ordre de priorité. */
export const PushModes = ({ modes, ...props }: ModesProps) => (
  <Card title={t(".title")} subtitle={t(".subtitle")} icon="adjustments-horizontal" id="push_settings_modes">
    <ul className="divide-y divide-line">
      {modes.map((mode) => (
        <PushMode key={mode.motive} mode={mode} {...props} />
      ))}
    </ul>
  </Card>
)
