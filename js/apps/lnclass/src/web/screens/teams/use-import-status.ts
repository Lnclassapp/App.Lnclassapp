import { useEffect, useRef, useState } from "react"
import type { ImportReportModel, ShowImportModel } from "#contracts/teams/imports.ts"
import { callApi, ScreenError } from "#web/lib/api.ts"

const RUNNING = ["queued", "validating", "importing"]
export const INTERVAL = 1000
/** Un import resté « importing » (tâche morte) n'interroge pas le serveur sans fin : 10 minutes, puis le dernier état reste affiché. */
export const MAX_POLLS = 600

/** Relit le rapport chaque seconde tant qu'il tourne ; s'arrête à la fin, au plafond, ou si une lecture échoue. */
export function useImportStatus(first: ImportReportModel): ImportReportModel {
  const [report, setReport] = useState(first)
  const polls = useRef(0)

  useEffect(() => {
    if (!RUNNING.includes(report.status) || polls.current >= MAX_POLLS) return
    polls.current += 1
    const leaving = new AbortController()
    const timer = setTimeout(async () => {
      const next = await readReport(report.publicId, leaving.signal)
      if (next !== null && !leaving.signal.aborted) setReport(next)
    }, INTERVAL)
    return () => {
      clearTimeout(timer)
      leaving.abort()
    }
  }, [report])

  return report
}

async function readReport(publicId: string, signal: AbortSignal): Promise<ImportReportModel | null> {
  try {
    const { ok, body } = await callApi(`/teams/imports/${publicId}`, { signal })
    return ok ? (body as ShowImportModel).import : null
  } catch (error) {
    if (signal.aborted || error instanceof ScreenError) return null // écran quitté, ou réseau coupé
    throw error
  }
}
