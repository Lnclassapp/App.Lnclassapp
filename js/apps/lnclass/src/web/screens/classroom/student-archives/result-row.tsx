import type { ArchivedResult } from "#contracts/classroom/student-archives.ts"
import studentArchives from "#i18n/generated/classroom/student_archives.ts"
import { l, scope } from "#i18n/index.ts"
import { asset } from "#web/lib/asset.ts"
import { subjectIllustration } from "#web/lib/subjects.ts"
import { GradeAndMedal } from "#web/screens/assessment/badges-helper.ts"

const t = scope(studentArchives, "classroom.student_archives.result_row")

/** Un exercice terminé, en lecture seule : jamais un lien. */
export function ResultRow({ result, hidden }: { result: ArchivedResult; hidden: boolean }) {
  const { path, tint } = subjectIllustration(result.materialSlug)
  return (
    <li className="flex items-center gap-3 py-3" hidden={hidden}>
      <span className={`grid size-11 shrink-0 place-items-center rounded-full ${tint}`} aria-hidden="true">
        <img src={asset(path)} alt="" className="size-7" loading="lazy" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 font-medium break-words text-ink">{result.exerciseTitle}</p>
        <p className="mt-0.5 text-sm text-mute">
          {t(".detail", { material: result.materialName, date: l(result.completedOn, t(".date_format")) })}
        </p>
      </div>
      <span data-medal="" className="shrink-0">
        <GradeAndMedal score={result.scorePercent} level={result.medal} />
      </span>
    </li>
  )
}
