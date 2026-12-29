import type { ArchivedClassroom, ArchivedResult, StudentArchiveModel } from "#contracts/classroom/student-archives.ts"
import studentArchives from "#i18n/generated/classroom/student_archives.ts"
import { l, numberWithDelimiter, scope } from "#i18n/index.ts"
import { Badge } from "#web/components/badge.tsx"
import { Icon } from "#web/components/icon.tsx"
import { RevealMore, useReveal } from "#web/components/reveal.tsx"
import { InnerHeader } from "#web/components/screens.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { Month } from "./month.tsx"

const t = scope(studentArchives, "classroom.student_archives.show")

/** « Mon historique », même sans classe active ; aucune ligne n'est un lien, une liste vide est masquée. */
export const StudentArchive = ({ model: { today, completedCount, results, classrooms } }: { model: StudentArchiveModel }) => (
  <Shell title={t(".page_title")} inner>
    <div id="student_archive" className="mx-auto w-full max-w-180 space-y-6 pb-6">
      <InnerHeader title={t(".title")} backHref="/students" />
      <Summary count={completedCount} />
      {results.length > 0 && <Results results={results} />}
      {classrooms.length > 0 && <Classrooms classrooms={classrooms} today={today} />}
    </div>
  </Shell>
)

const Summary = ({ count }: { count: number }) => (
  <div id="student_archive_summary" className="flex items-center gap-4 rounded-card bg-brand p-5 text-on-brand">
    <span className="grid size-12 shrink-0 place-items-center rounded-card bg-white text-brand-strong" aria-hidden="true">
      <Icon name="check-circle" size="lg" />
    </span>
    <div className="min-w-0">
      {count === 0 ? (
        <p className="font-display text-xl leading-tight font-medium">{t(".summary.none")}</p>
      ) : (
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-display text-4xl leading-none font-medium tabular-nums">{numberWithDelimiter(count)}</span>{" "}
          <span className="font-display text-lg font-medium">{t(".summary.count", { count })}</span>
        </p>
      )}
      <p className="mt-1 text-sm">{t(".summary.note")}</p>
    </div>
  </div>
)

/** Une section par mois ; « Voir plus » compte les lignes de toute la liste, dix par dix. */
function Results({ results }: { results: readonly ArchivedResult[] }) {
  const reveal = useReveal<HTMLDivElement>(results.length, { step: 10 })
  const months = Map.groupBy(
    results.map((result, index) => ({ result, ...reveal.item(index) })),
    ({ result }) => result.completedOn.slice(0, 7),
  )
  return (
    <section id="student_archive_results" aria-labelledby="student_archive_results_title">
      <h2 id="student_archive_results_title" className="px-1 pb-2 text-sm font-medium text-mute">
        {t(".results.title")}
      </h2>
      <div className="rounded-card bg-white px-4 py-3">
        <div className="space-y-2">
          {[...months].map(([month, rows]) => (
            <Month key={month} month={month} rows={rows} />
          ))}
        </div>
        <RevealMore reveal={reveal} />
      </div>
    </section>
  )
}

function Classrooms({ classrooms, today }: { classrooms: readonly ArchivedClassroom[]; today: string }) {
  const reveal = useReveal(classrooms.length)
  return (
    <section id="student_archive_classrooms" aria-labelledby="student_archive_classrooms_title">
      <h2 id="student_archive_classrooms_title" className="px-1 pb-2 text-sm font-medium text-mute">
        {t(".classrooms.title")}
      </h2>
      <div className="rounded-card bg-white px-4 py-1">
        <ul ref={reveal.ref} className="divide-y divide-line">
          {classrooms.map((classroom, index) => (
            <li
              key={`${classroom.joinedOn} ${classroom.schoolName} ${classroom.name}`}
              className="flex items-center gap-3 py-3"
              {...reveal.item(index)}
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-ln bg-brand-soft text-brand-strong" aria-hidden="true">
                <Icon name="academic-cap" />
              </span>
              <div className="min-w-0 flex-1">
                {/* Au téléphone, la période passe à la ligne plutôt que de tronquer le nom. */}
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <p className="min-w-0 font-medium break-words text-ink">{classroom.name}</p>
                  {classroom.isCurrent && (
                    <Badge tone="brand" size="sm">
                      {t(".classrooms.current")}
                    </Badge>
                  )}
                  <span className="ml-auto shrink-0 text-sm text-mute tabular-nums">{period(classroom, today)}</span>
                </div>
                <p className="line-clamp-2 text-sm text-mute">
                  {t.rich(".classrooms.detail_html", {
                    level: classroom.levelName,
                    school: classroom.schoolName,
                    year: <span className="whitespace-nowrap">{classroom.schoolYear}</span>,
                  })}
                </p>
              </div>
            </li>
          ))}
        </ul>
        <RevealMore reveal={reveal} />
      </div>
    </section>
  )
}

/** « depuis le 12 oct. » ou « du … au … », avec l'année quand elle n'est pas celle en cours. */
function period({ joinedOn, leftOn }: ArchivedClassroom, today: string): string {
  const day = (date: string) => l(date, t(date.slice(0, 4) === today.slice(0, 4) ? ".classrooms.day" : ".classrooms.day_year"))
  return leftOn === null
    ? t(".classrooms.since", { date: day(joinedOn) })
    : t(".classrooms.between", { from: day(joinedOn), to: day(leftOn) })
}
