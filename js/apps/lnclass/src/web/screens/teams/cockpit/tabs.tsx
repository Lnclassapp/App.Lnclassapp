import cockpit from "#i18n/generated/teams/cockpit/shared.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { cx } from "#web/lib/cx.ts"
import { withQuery } from "../cockpit-helper.ts"

const t = scope(cockpit, "teams.cockpit.tabs")

export const COCKPIT_PATHS = {
  cockpit: "/teams/dashboard",
  activity: "/teams/dashboard/activity",
  retention: "/teams/dashboard/retention",
  funnel: "/teams/dashboard/funnel",
  school_health: "/teams/dashboard/school_health",
  features: "/teams/dashboard/features",
  contents: "/teams/dashboard/contents",
  users: "/teams/dashboard/users",
  health: "/teams/dashboard/health",
} as const
export type CockpitTab = keyof typeof COCKPIT_PATHS

const TABS = Object.keys(COCKPIT_PATHS) as CockpitTab[]
/** Ces onglets raisonnent en jours ou en personnes : la semaine ne les suit pas. */
const WEEKLESS: readonly CockpitTab[] = ["activity", "users", "health"]

type CockpitTabsProps = {
  current: CockpitTab
  /** Le paramètre `week` de l'adresse, tel quel ; null s'il n'y est pas. */
  week: string | null
}

/** Des liens, jamais de JavaScript ; la semaine choisie suit d'un onglet à l'autre, les filtres restent propres au leur. */
export const CockpitTabs = ({ current, week }: CockpitTabsProps) => (
  <nav aria-label={t(".label")} className="mb-5">
    <ul className="scrollbar-none flex gap-2 overflow-x-auto border-b border-line">
      {TABS.map((tab) => (
        <li key={tab} className="shrink-0">
          <A
            href={WEEKLESS.includes(tab) ? COCKPIT_PATHS[tab] : withQuery(COCKPIT_PATHS[tab], { week })}
            aria-current={tab === current ? "page" : undefined}
            className={cx(
              "inline-flex min-h-tap items-center border-b-2 px-4 text-sm font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand",
              tab === current ? "border-brand text-ink" : "border-transparent text-mute hover:text-ink",
            )}
          >
            {t(`.${tab}`)}
          </A>
        </li>
      ))}
    </ul>
  </nav>
)
