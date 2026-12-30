import type { ArchivedResult } from "#contracts/classroom/student-archives.ts"
import studentArchives from "#i18n/generated/classroom/student_archives.ts"
import { l, scope } from "#i18n/index.ts"
import { ResultRow } from "./result-row.tsx"

const t = scope(studentArchives, "classroom.student_archives.month")

/** « Octobre 2026 » et ses lignes. ui-reveal-group : le mois reste masqué tant qu'aucune de ses lignes n'est révélée. */
export function Month({ month, rows }: { month: string; rows: readonly { result: ArchivedResult; hidden: boolean }[] }) {
  const titleId = `student_archive_month_${month.replace("-", "_")}`
  const name = l(`${month}-01`, t(".format"))
  return (
    <section aria-labelledby={titleId} className="ui-reveal-group">
      <h3 id={titleId} className="pt-2 text-xs font-medium tracking-widest text-mute uppercase">
        {name.charAt(0).toUpperCase() + name.slice(1)}
      </h3>
      <ul className="divide-y divide-line">
        {rows.map(({ result, hidden }, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: la liste est figée, et un exercice refait le même jour s'y trouve deux fois
          <ResultRow key={index} result={result} hidden={hidden} />
        ))}
      </ul>
    </section>
  )
}
