import type { ReactNode } from "react"
import type { CockpitFrameModel } from "#contracts/teams/cockpit/base.ts"
import { Shell } from "#web/layouts/shell.tsx"
import { CockpitHeader } from "./header.tsx"
import { COCKPIT_PATHS, type CockpitTab, CockpitTabs } from "./tabs.tsx"
import { WeekPicker } from "./week-picker.tsx"

type CockpitScreenProps = {
  tab: CockpitTab
  /** Le nom de la page dans l'onglet du navigateur. */
  pageTitle: string
  title: string
  model: CockpitFrameModel
  extra?: Readonly<Record<string, string>>
  children: ReactNode
}

/** Le cadre d'un onglet qui raisonne en semaines : en-tête, onglets, sélecteur ; il reste quand le contenu est en échec. */
export const CockpitScreen = ({ tab, pageTitle, title, model, extra, children }: CockpitScreenProps) => (
  <Shell title={pageTitle} navKey="dashboard">
    <CockpitHeader title={title} {...model} />
    <CockpitTabs current={tab} week={model.askedWeek} />
    <WeekPicker action={COCKPIT_PATHS[tab]} week={model.week} weeks={model.weeks} extra={extra} />
    {children}
  </Shell>
)
