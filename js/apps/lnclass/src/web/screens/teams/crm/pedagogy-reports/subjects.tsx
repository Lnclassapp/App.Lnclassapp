import type { ReportSubject } from "@lnclass/domain/crm/entities/pedagogy-report-prompt"
import reports from "#i18n/generated/teams/crm/pedagogy_reports.ts"
import { scope } from "#i18n/index.ts"
import { SubjectBadge } from "#web/components/badge.tsx"

const t = scope(reports, "teams.crm.pedagogy_reports.subjects")

/** « Réussite par matière ». */
export const Subjects = ({ subjects }: { subjects: readonly ReportSubject[] }) =>
  subjects.length === 0 ? (
    <p className="text-sm text-mute">{t(".empty")}</p>
  ) : (
    <div className="overflow-x-auto rounded-card border border-line">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">{t(".caption")}</caption>
        <thead className="bg-surface-soft text-mute">
          <tr>
            <th scope="col" className="px-4 py-2 font-medium">
              {t(".subject")}
            </th>
            <th scope="col" className="px-4 py-2 text-right font-medium">
              {t(".sessions")}
            </th>
            <th scope="col" className="px-4 py-2 text-right font-medium">
              {t(".average")}
            </th>
          </tr>
        </thead>
        <tbody>
          {subjects.map(({ name, category, sessionsCount, averagePercent }) => (
            <tr key={name} className="border-t border-line print:break-inside-avoid">
              <th scope="row" className="px-4 py-2 font-normal">
                <SubjectBadge name={name} category={category} size="sm" />
              </th>
              <td className="px-4 py-2 text-right tabular-nums">{sessionsCount}</td>
              <td className="px-4 py-2 text-right font-medium tabular-nums">{t(".percent", { value: averagePercent })}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
