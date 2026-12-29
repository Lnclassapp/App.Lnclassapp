import type { PedagogyReportPrompt } from "@lnclass/domain/crm/entities/pedagogy-report-prompt"
import { type ReactNode, useState } from "react"
import type { PedagogyReportModel, PedagogyReportReply } from "#contracts/teams/crm/pedagogy-reports.ts"
import reports from "#i18n/generated/teams/crm/pedagogy_reports.ts"
import { l, scope } from "#i18n/index.ts"
import { PrintButton } from "#web/components/browser-buttons.tsx"
import { BackLink, PageHeader } from "#web/components/page-header.tsx"
import { EmptyState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { cx } from "#web/lib/cx.ts"
import { useAction } from "#web/lib/use-action.ts"
import { Generation } from "../generations/generation.tsx"
import { Figures } from "./figures.tsx"
import { Gaps } from "./gaps.tsx"
import { Subjects } from "./subjects.tsx"
import { Synthesis } from "./synthesis.tsx"

const t = scope(reports, "teams.crm.pedagogy_reports.show")
// Le type suit la règle du domaine ; sa valeur ferait venir tout le texte envoyé à l'assistant.
const DAYS: { days: typeof PedagogyReportPrompt.WINDOW_DAYS } = { days: 30 }

/** Le rapport imprimable d'une école : ses chiffres sur 30 jours, puis la synthèse de l'assistant. */
export function PedagogyReport({ schoolPublicId, schoolName, drenaName, preparedOn, generation, report }: PedagogyReportModel) {
  return (
    <Shell title={t(".page_title", { school: schoolName })} navKey="schools">
      <div className="mx-auto w-full max-w-240 space-y-8 print:max-w-none print:bg-white">
        <div className="print:hidden">
          <BackLink label={schoolName} href={`/teams/schools/${schoolPublicId}#school_crm`} />
        </div>
        <PageHeader title={t(".title")} subtitle={t(".subtitle", { school: schoolName, ...DAYS })}>
          <PrintButton variant="secondary" className="print:hidden">
            {t(".print")}
          </PrintButton>
        </PageHeader>
        <dl className="-mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-mute">
          {[
            [t(".school"), schoolName],
            [t(".drena"), drenaName],
            [t(".period"), t(".period_value", DAYS)],
            [t(".prepared_on"), l(preparedOn, "long")],
          ].map(([term, detail]) => (
            <div key={term} className="flex gap-1">
              <dt>{term}</dt>
              <dd className="text-ink">{detail}</dd>
            </div>
          ))}
        </dl>
        {report ? (
          <>
            <Figures {...report.figures} />
            <Section name="subjects" unbroken>
              <Subjects subjects={report.subjects} />
            </Section>
            <Section name="gaps" unbroken>
              <Gaps gaps={report.gaps} />
            </Section>
            <Section name="synthesis">
              <Written schoolPublicId={schoolPublicId} generation={generation} />
            </Section>
          </>
        ) : (
          <NoActivity />
        )}
      </div>
    </Shell>
  )
}

/** CA-30 : aussi dans la carte « Assistants », quand la demande est refusée. */
export const NoActivity = () => (
  <EmptyState
    title={t("teams.crm.pedagogy_reports.no_activity.title")}
    description={t("teams.crm.pedagogy_reports.no_activity.description")}
    icon="chart-bar"
  />
)

type SectionProps = { name: "subjects" | "gaps" | "synthesis"; unbroken?: boolean; children: ReactNode }
const Section = ({ name, unbroken = false, children }: SectionProps) => (
  <section aria-labelledby={`report_${name}_title`} className={cx("space-y-3", unbroken && "print:break-inside-avoid")}>
    <h2 id={`report_${name}_title`} className="font-display text-xl font-medium">
      {t(`.${name}`)}
    </h2>
    {children}
  </section>
)

/** « Réessayer » prépare une nouvelle synthèse sur place ; comme en Rails, un refus ne s'affiche pas ici. */
function Written({ schoolPublicId, generation: asked }: Pick<PedagogyReportModel, "schoolPublicId" | "generation">) {
  const [generation, setGeneration] = useState(asked)
  const { run } = useAction<PedagogyReportReply>({
    onSuccess: (reply) => {
      if ("generation" in reply) setGeneration(reply.generation)
      return false
    },
  })
  return (
    <Generation generation={generation} onRetry={() => void run(`/teams/schools/${schoolPublicId}/pedagogy-reports`)}>
      {({ kind, ready }) => kind === "pedagogy_report" && ready && <Synthesis {...ready} />}
    </Generation>
  )
}
