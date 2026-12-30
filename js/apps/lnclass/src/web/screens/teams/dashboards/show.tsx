import type { DashboardModel } from "#contracts/teams/dashboards.ts"
import cockpit from "#i18n/generated/teams/cockpit/cockpit.ts"
import reports from "#i18n/generated/teams/revision_reports.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Acquisition } from "../cockpit/cockpit/acquisition.tsx"
import { Levers } from "../cockpit/cockpit/levers.tsx"
import { Moved } from "../cockpit/cockpit/moved.tsx"
import { NorthStar } from "../cockpit/cockpit/north-star.tsx"
import { Revenue } from "../cockpit/cockpit/revenue.tsx"
import { CockpitScreen } from "../cockpit/screen.tsx"
import { COCKPIT_PATHS } from "../cockpit/tabs.tsx"
import { withQuery } from "../cockpit-helper.ts"
import { FrameError } from "./frame-error.tsx"

const t = scope(cockpit, "teams.cockpit.cockpit.show")
const tReports = scope(reports, "teams.revision_reports.show")

export const ShowDashboard = (model: DashboardModel) => (
  <CockpitScreen tab="cockpit" pageTitle={t(".page_title")} title={t(".title")} model={model}>
    {model.failed ? <FrameError /> : <Summary {...model} />}
    <p className="mt-5 text-sm text-mute">{t(".decision")}</p>
    <div className="mt-5">
      <Button href="/teams/dashboard/fiches" variant="secondary" icon="book-open">
        {tReports(".title")}
      </Button>
    </div>
  </CockpitScreen>
)

function Summary({ summary, week, weeks, askedWeek }: Extract<DashboardModel, { failed: false }>) {
  const links = {
    activated: withQuery(COCKPIT_PATHS.funnel, { week: askedWeek }),
    retention: withQuery(COCKPIT_PATHS.retention, { week: askedWeek }),
    teachers: withQuery(COCKPIT_PATHS.retention, { week: askedWeek, population: "teachers" }),
    classes: withQuery(COCKPIT_PATHS.school_health, { week: askedWeek }),
  }
  return (
    <div className="space-y-5">
      <NorthStar summary={summary} week={week} weeks={weeks} />
      <Levers levers={summary.levers} links={links} />
      <Moved movements={summary.movements} links={links} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Acquisition sources={summary.sources} />
        <Revenue cards={summary.cardsActivated} />
      </div>
    </div>
  )
}
