import type { ReactNode } from "react"
import type { ImportReportModel } from "#contracts/teams/imports.ts"
import regenerations from "#i18n/generated/teams/code_regenerations.ts"
import imports from "#i18n/generated/teams/imports.ts"
import { l, scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { InfoTip } from "#web/components/info-tip.tsx"
import { importStatusLabel } from "../../catalog/import-status-helper.ts"
import { importDetailLabel, importStatusTone, isRegeneration, reportText } from "../imports-helper.ts"
import { useImportStatus } from "../use-import-status.ts"
import { Counters } from "./counters.tsx"
import { Files } from "./files.tsx"
import { ImportErrors } from "./import-errors.tsx"

const t = scope(imports, "teams.imports.status")
const ofRegeneration = scope(regenerations, "teams.imports.status")
/** StartImport::STALE_AFTER, en minutes : la limite au-delà de laquelle le serveur dit un rapport bloqué. */
const STALE_MINUTES = 10

/** Le suivi d'un import, relu chaque seconde tant qu'il tourne : phase et progression, puis bilan, ou motif du rejet. */
export function ImportStatus({ report: first }: { report: ImportReportModel }) {
  const report = useImportStatus(first)
  const { kind, status, finishedAt } = report
  return (
    <div id="import_status">
      <div data-status={status} className="space-y-5" aria-live="polite">
        <div className="flex flex-wrap items-center gap-3">
          <Badge tone={importStatusTone(status)} dot>
            {importStatusLabel(report)}
          </Badge>
          {finishedAt && <span className="text-sm text-mute">{t(".finished_at", { time: l(finishedAt, "short") })}</span>}
        </div>
        {["queued", "validating", "importing"].includes(status) && <Progression report={report} />}
        {status === "completed" && <Completed report={report} />}
        {status === "rejected" && (
          <>
            <Refusal>{t(report.fileCount > 1 ? ".rejected_files" : ".rejected")}</Refusal>
            {report.fileCount > 1 && <Files files={report.files} />}
            <ImportErrors report={report} />
          </>
        )}
        {status === "failed" && (
          <>
            <Refusal>{reportText(kind, "failed")}</Refusal>
            {/* Une régénération échouée a pu changer des codes avant de s'arrêter : elle le dit, et le motif de l'arrêt (UDR-0105). */}
            {isRegeneration(kind) && (
              <>
                <Counters report={report} />
                {report.importErrors.length > 0 && <ImportErrors report={report} />}
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}

/** Sans signe de vie depuis la limite, la tâche est morte (ADR-0096 §4.3) ; le suivi continue, au cas où elle reprendrait. */
function Progression({ report: { kind, status, isStalled, processedCount } }: { report: ImportReportModel }) {
  const phase = reportText(kind, `phases.${status}`)
  return (
    <div className="space-y-2">
      {isStalled ? (
        <div id="import_stalled" role="alert" className="rounded-ln bg-warning-soft px-4 py-3 text-sm font-medium text-ink">
          {reportText(kind, "stalled", { minutes: STALE_MINUTES })}
        </div>
      ) : (
        <>
          <p className="text-sm font-medium">{phase}</p>
          <progress className="h-2 w-full overflow-hidden rounded-full accent-brand" aria-label={phase} />
        </>
      )}
      <p className="text-sm text-mute">{reportText(kind, "processed", { count: processedCount })}</p>
    </div>
  )
}

function Completed({ report }: { report: ImportReportModel }) {
  const { kind, details, files, importErrors } = report
  const skipped = reportText(kind, "counters.skipped")
  return (
    <>
      <Counters report={report} />
      {isRegeneration(kind) && (
        <div id="import_skipped_tip" className="-mt-2 text-sm text-mute">
          {skipped} <InfoTip label={skipped}>{ofRegeneration(".skipped_tip")}</InfoTip>
        </div>
      )}
      {Object.keys(details).length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-medium">{t(".details_title")}</h3>
          <ul className="space-y-1 text-sm">
            {Object.entries(details).map(([key, value]) => (
              <li key={key}>
                {importDetailLabel(key)} : <span className="font-medium tabular-nums">{String(value ?? "")}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {files.length > 0 && <Files files={files} />}
      {importErrors.length > 0 && <ImportErrors report={report} />}
    </>
  )
}

const Refusal = ({ children }: { children: ReactNode }) => (
  <div role="alert" className="rounded-ln bg-error-soft px-4 py-3 text-sm font-medium text-error">
    {children}
  </div>
)
