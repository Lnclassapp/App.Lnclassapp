import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import type { Call } from "./compare.ts"
import type { Difference } from "./content.ts"
import type { Screen } from "./screens.ts"

export type Case = {
  lot: string
  method: string
  route: string
  path: string
  role: string
  action?: string
  left: string
  right: string
  accepted: Difference[]
  differences: Difference[]
  jobs: [string[], string[]]
  screens: Screen[]
}
export type Accepted = {
  path: string
  kind: Difference["kind"]
  reason: string
  contains?: string
  /** La ligne entière, quand un morceau en couvrirait d'autres. */
  line?: string
  /** L'autre moitié d'un déplacement ou d'un remplacement : sans elle, la ligne a vraiment disparu. */
  with?: string
  /** La ou les seules saisies visées ; null : l'envoi sans saisie. */
  action?: string | readonly (string | null)[]
}

/** Un écart voulu (accepted.json) : une route, une sorte, sa raison ; le reste le restreint à une ligne, à une paire ou à une saisie. */
export function sortAccepted(
  call: Call,
  differences: readonly Difference[],
  accepted: readonly Accepted[],
): Pick<Case, "accepted" | "differences"> {
  const rules = accepted.filter((rule) => rule.path === call.route.path && aimsAt(rule, call.action))
  const isAccepted = (kind: Difference["kind"], line: string, lines: readonly string[]): boolean =>
    rules.some(
      (rule) =>
        rule.kind === kind &&
        line.includes(rule.contains ?? "") &&
        line === (rule.line ?? line) &&
        (rule.with === undefined || lines.includes(rule.with)),
    )
  const keep = (wanted: boolean): Difference[] =>
    differences
      .map(({ kind, lines }) => ({ kind, lines: lines.filter((line) => isAccepted(kind, line, lines) === wanted) }))
      .filter(({ lines }) => lines.length > 0)
  return { accepted: keep(true), differences: keep(false) }
}
const aimsAt = ({ action }: Accepted, sent: string | undefined): boolean => action === undefined || [action].flat().includes(sent ?? null)

/** « espaces » est un avis, pas un échec. */
export const isFailed = (entry: Case): boolean => entry.differences.some(({ kind }) => kind !== "espaces")

/** Une panne des deux côtés ne prouve rien : ni identique, ni en écart, à lire à part. */
export const isBothBroken = (entry: Case): boolean => entry.left === "500" && entry.right === "500"

const LINES_PER_CASE = 12

export function markdown(cases: readonly Case[], names: readonly [string, string]): string {
  const out: string[] = [`# ${names[0]} et ${names[1]}`, ""]
  for (const lot of [...new Set(cases.map((entry) => entry.lot))]) {
    const own = cases.filter((entry) => entry.lot === lot)
    const broken = own.filter(isBothBroken)
    out.push(
      `## ${lot} : ${own.filter((entry) => !isFailed(entry) && !isBothBroken(entry)).length} / ${own.length} appels identiques`,
      "",
      "| Route | Appels | Écarts | Sortes | Pixels |",
      "|---|--:|--:|---|--:|",
    )
    for (const route of [...new Set(own.map(nameOf))]) {
      const all = own.filter((entry) => nameOf(entry) === route)
      const kinds = new Map<string, number>()
      for (const { kind } of all.flatMap((entry) => entry.differences)) kinds.set(kind, (kinds.get(kind) ?? 0) + 1)
      const score = Math.max(-1, ...all.flatMap((entry) => entry.screens.map((screen) => screen.score)))
      out.push(
        `| \`${route}\` | ${all.length} | ${all.filter(isFailed).length} | ${[...kinds].map(([kind, count]) => `${kind} ${count}`).join(", ")} | ${score < 0 ? "" : percent(score)} |`,
      )
    }
    out.push("", ...own.filter((entry) => entry.differences.length > 0).flatMap(details))
    if (broken.length > 0) out.push("", `### ${broken.length} appels en 500 des deux côtés : rien n'est prouvé`, "", ...broken.map(heading))
  }
  return `${out.join("\n")}\n`
}
const nameOf = (entry: Case): string => `${entry.method} ${entry.route}${entry.action ? ` (${entry.action})` : ""}`
const percent = (score: number): string => `${(score * 100).toFixed(2)} %`
const heading = (entry: Case): string => `- ${entry.method} \`${entry.path}\` · ${entry.role}${entry.action ? ` · ${entry.action}` : ""}`
const details = (entry: Case): string[] => {
  const lines = entry.differences.flatMap(({ kind, lines }) => lines.map((line) => `  ${kind} : ${line}`))
  const more = lines.length - LINES_PER_CASE
  return [heading(entry), "  ```", ...lines.slice(0, LINES_PER_CASE), ...(more > 0 ? [`  … ${more} de plus, dans le JSON`] : []), "  ```"]
}

export function writeReport(folder: string, cases: readonly Case[], names: readonly [string, string]): string {
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, "resultat.json"), `${JSON.stringify(cases, null, 1)}\n`)
  const file = join(folder, "resultat.md")
  writeFileSync(file, markdown(cases, names))
  return file
}
