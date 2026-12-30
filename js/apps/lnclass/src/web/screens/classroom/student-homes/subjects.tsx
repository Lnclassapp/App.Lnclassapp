import type { HomeSubject } from "#contracts/classroom/student-homes.ts"
import studentHomes from "#i18n/generated/classroom/student_homes.ts"
import navigation from "#i18n/generated/shared/navigation.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { SubjectBubble } from "#web/components/subject-bubble.tsx"
import { asset } from "#web/lib/asset.ts"
import { cx } from "#web/lib/cx.ts"
import { useShell } from "#web/lib/shell-context.tsx"
import { subjectIllustration } from "#web/lib/subjects.ts"
import { MoreSheet } from "./more-sheet.tsx"

const t = scope(studentHomes, "classroom.student_homes.subjects")
const tNavigation = scope(navigation, "shared.navigation")
const TILE =
  "group flex min-h-tap flex-col items-center gap-2.5 rounded-ln px-0.5 text-center text-sm leading-tight font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"

/** « Mes matières » : un rond teinté par matière, « Révisions » chez un pilote, puis « Plus » sous lg. Le titre est seulement lu. */
export function Subjects({ subjects }: { subjects: readonly HomeSubject[] }) {
  const { studyRoom } = useShell()
  return (
    <nav id="student_subjects" aria-labelledby="student_subjects_title">
      <h2 id="student_subjects_title" className="sr-only">
        {t(".label")}
      </h2>
      <ul className="grid grid-cols-4 gap-y-4 lg:grid-cols-8 lg:gap-x-2">
        {subjects.map((subject) => (
          <Subject key={subject.slug} {...subject} />
        ))}
        {studyRoom && (
          <li id="student_study_room_cell">
            <SubjectBubble
              label={tNavigation(".study_room_bubble")}
              icon="light-bulb"
              tint="bg-tint-yellow"
              href="/salle-de-revision"
              id="study_room_home_link"
            />
          </li>
        )}
        <li id="student_more_cell" className="lg:hidden">
          <MoreSheet tile={TILE} />
        </li>
      </ul>
      {subjects.length === 0 && <p className="mt-3 text-center text-meta text-mute">{t(".empty")}</p>}
    </nav>
  )
}

/** Le nom court est affiché, le nom entier lu ; le point ambre d'un retard est dit en mots après le nom. */
function Subject({ slug, name, late }: HomeSubject) {
  const { path, tint } = subjectIllustration(slug)
  const short = t.maybe(`.short_names.${slug}`) ?? name
  return (
    <li>
      <A href={`/courses?material=${slug}`} id={`subject_${slug}`} className={TILE}>
        <span className={cx("relative grid size-14 place-items-center rounded-full transition group-active:scale-95", tint)}>
          <img src={asset(path)} alt="" className="size-9" aria-hidden="true" loading="lazy" />
          {late && <span className="absolute top-0 right-0 size-2.5 rounded-full bg-warning-dot ring-2 ring-white" aria-hidden="true" />}
        </span>
        {short === name ? (
          <span className="break-words">{name}</span>
        ) : (
          <>
            <span className="break-words" aria-hidden="true">
              {short}
            </span>
            <span className="sr-only">{name}</span>
          </>
        )}
        {late && <span className="sr-only">{t(".late")}</span>}
      </A>
    </li>
  )
}
