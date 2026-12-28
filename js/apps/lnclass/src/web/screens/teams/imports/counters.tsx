import type { ImportReportModel } from "#contracts/teams/imports.ts"
import { reportText } from "../imports-helper.ts"

/** Les quatre compteurs d'un rapport : importés, ignorés, en erreur, total ; leurs noms sont ceux du type du rapport. */
export function Counters({ report }: { report: ImportReportModel }) {
  const counters = { imported: report.importedCount, skipped: report.skippedCount, errors: report.errorCount, total: report.totalCount }
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {Object.entries(counters).map(([counter, value]) => (
        <div key={counter} className="rounded-ln bg-mist px-4 py-3">
          <dt className="text-xs text-mute">{reportText(report.kind, `counters.${counter}`)}</dt>
          <dd id={`import_counter_${counter}`} className="font-display text-2xl font-medium tabular-nums">
            {value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
