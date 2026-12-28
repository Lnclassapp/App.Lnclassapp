import { judgeReport } from "./domain/report-verdict.ts"
import type { StoredReport } from "./infrastructure/reports.ts"

const date = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Abidjan" })
const HEADINGS = ["Critère", "Mesuré", "Attendu", "Verdict"]

/** Un tableau par téléphone, tiré de son dernier rapport. */
export function reportTables(reports: readonly StoredReport[]): string {
  if (reports.length === 0) return "Aucun rapport reçu : tous les critères sont non mesurés."
  const devices = [...new Set(reports.map(({ report }) => report.device_id))]
  const receivedFrom = (device: string) => reports.filter(({ report }) => report.device_id === device)
  return devices.map((device, index) => describeDevice(receivedFrom(device), index + 1)).join("\n\n")
}

function describeDevice(received: readonly StoredReport[], rank: number): string {
  const last = received.at(-1)
  if (last === undefined) return ""
  const { device, taken_at } = last.report
  const facts = [
    device.memory_gb === null ? "mémoire inconnue" : `${device.memory_gb} Go`,
    device.cores === null ? "cœurs inconnus" : `${device.cores} cœurs`,
    `écran ${device.screen}`,
    device.standalone ? "app installée" : "dans le navigateur, PAS installée",
  ]
  return [
    `Téléphone ${rank} : ${facts.join(", ")}`,
    device.user_agent,
    `Mesuré le ${date.format(new Date(taken_at))}, reçu le ${date.format(last.received_at)} (rapports reçus : ${received.length}, seul le dernier compte)`,
    "",
    ...table([HEADINGS, ...judgeReport(last.report).map(({ name, measured, expected, verdict }) => [name, measured, expected, verdict])]),
  ].join("\n")
}

function table(cells: string[][]): string[] {
  const widths = HEADINGS.map((_, column) => Math.max(...cells.map((row) => row[column]?.length ?? 0)))
  const lines = cells.map((row) => `| ${row.map((cell, column) => cell.padEnd(widths[column] ?? 0)).join(" | ")} |`)
  const rule = `|${widths.map((width) => "-".repeat(width + 2)).join("|")}|`
  return [lines[0] ?? "", rule, ...lines.slice(1)]
}
