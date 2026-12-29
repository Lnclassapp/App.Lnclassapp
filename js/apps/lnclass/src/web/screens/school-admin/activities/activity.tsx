import { Fragment } from "react"
import type { ActivityEventModel, ActivityModel, ActivityTeacher } from "#contracts/school-admin/activities.ts"
import activities from "#i18n/generated/school_admin/activities.ts"
import { l, scope, toDate } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Icon, type IconName } from "#web/components/icon.tsx"
import { EmptyState } from "#web/components/states.tsx"

const t = scope(activities, "school_admin.activities.activity")
const ICONS: Readonly<Record<ActivityEventModel["kind"], IconName>> = {
  assignment: "clipboard-document-list",
  student_joined: "user-plus",
  teacher_joined: "academic-cap",
}
const DAY_MS = 86_400_000
// Le fuseau de l'application (Africa/Abidjan) est l'UTC.
const dayOf = (moment: Parameters<typeof toDate>[0]): string => toDate(moment).toISOString().slice(0, 10)

/** Le contenu de « Activité récente », groupé par jour : Aujourd'hui, Hier, puis « Mardi 29 sept. ». */
export function Activity({ today, events }: ActivityModel) {
  if (events.length === 0) return <EmptyState title={t(".empty")} icon="bolt" />
  const yesterday = dayOf(new Date(toDate(today).getTime() - DAY_MS))
  const titles = new Map([
    [today as string, t(".today")],
    [yesterday, t(".yesterday")],
  ])
  return [...Map.groupBy(events, ({ at }) => dayOf(at))].map(([day, dayEvents]) => (
    <Fragment key={day}>
      <h3 className="mt-4 first:mt-0 mb-1 text-xs font-medium tracking-wider text-mute uppercase">
        {titles.get(day) ?? capitalized(l(day, t(".day_format")))}
      </h3>
      <ul className="divide-y divide-line">
        {dayEvents.map((event, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: aucun identifiant n'est servi, la liste ne se réordonne pas
          <li key={index} className="flex min-h-tap items-center gap-3 py-2">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-mist text-mute">
              <Icon name={ICONS[event.kind]} variant="mini" size="sm" />
            </span>
            <p className="min-w-0 flex-1 text-sm text-ink">
              <Sentence event={event} />
            </p>
            <time
              dateTime={toDate(event.at)
                .toISOString()
                .replace(/\.\d+Z$/, "Z")}
              className="shrink-0 text-xs text-mute tabular-nums"
            >
              {l(event.at, t(".time_format"))}
            </time>
          </li>
        ))}
      </ul>
    </Fragment>
  ))
}

const capitalized = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/** « M. Kouassi », « Mme Kouassi », ou sa seule fonction une fois anonymisé. */
const teacherName = (teacher: ActivityTeacher): string =>
  teacher ? t.dynamic(`.teacher.${teacher.gender}`, { name: teacher.lastName }) : t(".teacher.anonymized")

function Sentence({ event }: { event: ActivityEventModel }) {
  if (event.kind === "teacher_joined") return t(".teacher_joined", { teacher: teacherName(event.teacher) })
  const classroom = (
    <A href={`/school-admin/classrooms/${event.classroom.publicId}`} className="font-medium text-brand-strong hover:underline">
      {event.classroom.name}
    </A>
  )
  if (event.kind === "assignment")
    return t.rich(".assignment_html", { teacher: teacherName(event.teacher), exercise: event.exerciseTitle, classroom })
  return t.rich(".student_joined_html", { student: t(".student", { first_name: event.firstName, initial: event.lastInitial }), classroom })
}
