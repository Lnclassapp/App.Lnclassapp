import type { PedagogyFigures } from "#contracts/teams/crm/pedagogy-reports.ts"
import reports from "#i18n/generated/teams/crm/pedagogy_reports.ts"
import { scope } from "#i18n/index.ts"
import { Card } from "#web/components/card.tsx"

const t = scope(reports, "teams.crm.pedagogy_reports.figures")
const percent = (value: number | null) => (value === null ? t(".unknown") : t(".percent", { value }))

export const Figures = ({ activeStudentsCount, assignmentsCount, submissionRate, averagePercent }: PedagogyFigures) => (
  <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
    {(
      [
        ["active", activeStudentsCount],
        ["assignments", assignmentsCount],
        ["submission", percent(submissionRate)],
        ["success", percent(averagePercent)],
      ] as const
    ).map(([key, value]) => (
      <li key={key} data-testid="figure" className="min-w-0 print:break-inside-avoid">
        <Card padding="sm">
          <div data-testid={`figure-${key}`}>
            <p className="text-sm text-mute">{t(`.${key}`)}</p>
            <p className="mt-1 font-display text-3xl font-medium">{value}</p>
          </div>
        </Card>
      </li>
    ))}
  </ul>
)
