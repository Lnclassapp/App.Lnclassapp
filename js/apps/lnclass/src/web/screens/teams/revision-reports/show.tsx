import type { ReactNode } from "react"
import type { REPORT_METRICS, REPORT_PLACEMENTS, RevisionReportModel } from "#contracts/teams/revision-reports.ts"
import revisionReports from "#i18n/generated/teams/revision_reports.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Button } from "#web/components/button.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { Filters, reportPath } from "./filters.tsx"

/** Recopiées, mais vérifiées par le type : importer la valeur enverrait zod (22 Ko) au navigateur. */
const METRICS: typeof REPORT_METRICS = [
  "visit_landed",
  "revision_sheet_opened",
  "notion_practice_started",
  "notion_practice_completed",
  "revision_contact_submitted",
  "revision_pdf_requested",
]
const PLACEMENTS: typeof REPORT_PLACEMENTS = ["sheet", "result", "print", "unknown"]

const t = scope(revisionReports, "teams.revision_reports.show")
const VALUE = "mt-1 text-2xl font-medium text-ink"

/** Les mesures des fiches ouvertes sans compte, ou l'état vide. */
export const RevisionReport = ({ filters, report }: RevisionReportModel) => (
  <Shell title={t(".title")} navKey="dashboard">
    <section id="revision-report" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-medium text-ink">{t(".title")}</h1>
        <Button href={reportPath("/teams/dashboard/fiches/contacts", filters)} variant="secondary" preload={false}>
          {t(".contacts")}
        </Button>
      </div>
      <Filters filters={filters} destination="/teams/dashboard/fiches" withSource />
      {report ? (
        <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {METRICS.map((name) => (
            <Figure key={name} label={t(`.metrics.${name}`)}>
              <dd data-metric={name} className={VALUE}>
                {report.metrics[name]}
              </dd>
            </Figure>
          ))}
          {PLACEMENTS.map((placement) => (
            <Figure key={placement} label={t(`.clicks.${placement}`)}>
              <dd data-placement={placement} className={VALUE}>
                {report.clicks[placement]}
              </dd>
            </Figure>
          ))}
          <Figure label={t(".returns")}>
            <dd id="revision-whatsapp-returns" className={VALUE}>
              {report.whatsappReturns}
            </dd>
          </Figure>
        </dl>
      ) : (
        <div id="revision-report-empty">
          <EmptyState title={t(".empty")} icon="book-open" />
        </div>
      )}
      <A href={`/teams/dashboard?period=${filters.period}`} className="text-brand-strong underline">
        {t(".back")}
      </A>
    </section>
  </Shell>
)

const Figure = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="rounded-card border border-line bg-white p-4">
    <dt className="text-sm text-mute">{label}</dt>
    {children}
  </div>
)
