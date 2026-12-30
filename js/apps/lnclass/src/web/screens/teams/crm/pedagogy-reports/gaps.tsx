import type { ReportGap } from "@lnclass/domain/crm/entities/pedagogy-report-prompt"
import reports from "#i18n/generated/teams/crm/pedagogy_reports.ts"
import { scope } from "#i18n/index.ts"

const t = scope(reports, "teams.crm.pedagogy_reports.gaps")

/** « Notions à retravailler ». */
export const Gaps = ({ gaps }: { gaps: readonly ReportGap[] }) =>
  gaps.length === 0 ? (
    <p className="text-sm text-mute">{t(".empty")}</p>
  ) : (
    <ol className="divide-y divide-line rounded-card border border-line">
      {gaps.map(({ name, courseName, studentsCount }, index) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: une liste figée, où deux notions peuvent porter le même nom
          key={index}
          data-testid="gap"
          className="flex items-center justify-between gap-4 px-4 py-3 print:break-inside-avoid"
        >
          <div className="min-w-0">
            <p className="font-medium">{name}</p>
            <p className="text-sm text-mute">{courseName}</p>
          </div>
          <p className="shrink-0 text-sm tabular-nums">{t(".students", { count: studentsCount })}</p>
        </li>
      ))}
    </ol>
  )
