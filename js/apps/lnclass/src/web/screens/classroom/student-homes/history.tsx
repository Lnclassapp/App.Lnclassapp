import type { HomeHistoryModel, HomeHistoryRow } from "#contracts/classroom/student-homes.ts"
import { addDays } from "@lnclass/domain/shared/calendar-date"
import studentHomes from "#i18n/generated/classroom/student_homes.ts"
import { l, scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { ButtonTo } from "#web/components/action-form.tsx"
import { asset } from "#web/lib/asset.ts"
import { subjectIllustration } from "#web/lib/subjects.ts"
import { GradeAndMedal } from "../../assessment/badges-helper.tsx"

const t = scope(studentHomes, "classroom.student_homes.history")

/** Les 3 dernières copies touchées, par jour ; aucune copie : rien, ni titre ni phrase. */
export function History({ model: { today, sessions, moreCount } }: { model: HomeHistoryModel }) {
  if (sessions.length === 0) return null
  return (
    <section id="student_history" aria-labelledby="student_history_title" className="py-3 lg:p-0">
      <h2 id="student_history_title" className="px-1 pb-2 text-sm font-semibold text-mute">
        {t(".title")}
      </h2>
      <div className="rounded-card bg-white px-4 pb-1">
        {[...Map.groupBy(sessions, ({ day }) => day)].map(([day, daySessions]) => (
          <section key={day} aria-labelledby={`history_day_${day}`} className="space-y-1">
            <h3 id={`history_day_${day}`} className="pt-2 text-xs font-medium tracking-wide text-mute uppercase">
              {day === today ? t(".today") : day === addDays(today, -1) ? t(".yesterday") : l(day, "due_long")}
            </h3>
            <ul>
              {daySessions.map((session) => (
                <Copy key={session.publicId} session={session} />
              ))}
            </ul>
          </section>
        ))}
        {/* « Voir plus (n) » compte ce que Mon historique montre : les copies terminées. */}
        {moreCount > 0 && (
          <A
            href="/students/archive"
            id="student_history_more"
            top
            className="-mx-4 flex min-h-tap items-center justify-center text-base font-semibold text-brand-strong hover:bg-mist focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
          >
            {t(".more", { count: moreCount })}
          </A>
        )}
      </div>
    </section>
  )
}

/** En cours : toute la ligne reprend la copie, sans second bouton ; terminée : la ligne mène à son résultat. */
function Copy({ session }: { session: HomeHistoryRow }) {
  const { publicId, exerciseTitle: title, inProgress } = session
  return (
    <li className="flex items-center gap-2">
      <A
        href={inProgress ? `/sessions/${publicId}` : `/sessions/${publicId}/result`}
        aria-label={inProgress ? t(".resume_label", { title }) : undefined}
        top
        className="group -mx-2 flex min-h-tap min-w-0 flex-1 items-center gap-3 rounded-ln px-2 py-2 transition hover:bg-mist focus-visible:outline-2 focus-visible:outline-brand"
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-soft" aria-hidden="true">
          <img src={asset(subjectIllustration(session.materialSlug).path)} alt="" className="size-6" loading="lazy" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 block text-sm break-words text-ink">{title}</span>
          <span className="block text-meta text-mute">{session.materialName}</span>
        </span>
        {inProgress ? (
          <span data-progress="" className="shrink-0 text-sm text-mute">
            {t(".in_progress", { answered: session.answeredCount, total: session.questionCount })}
          </span>
        ) : (
          <span data-medal="" className="shrink-0">
            <GradeAndMedal score={session.scorePercent} level={session.medal} />
          </span>
        )}
      </A>
      {/* Pendant la pause de « Recommencer », pas de bouton : la page de l'exercice dit l'heure de reprise. */}
      {session.canRedo && (
        <ButtonTo
          action={`/exercises/${session.exercisePublicId}/sessions`}
          form={{ className: "shrink-0" }}
          top
          className="ui-button ui-button-sm ui-button-secondary"
          aria-label={t(".redo_label", { title })}
        >
          {t(".redo")}
        </ButtonTo>
      )}
    </li>
  )
}
