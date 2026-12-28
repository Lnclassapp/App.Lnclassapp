import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { ArchivedStaffRow, TeamHomeModel } from "#contracts/teams/homes.ts"
import homes from "#i18n/generated/teams/homes.ts"
import { l, scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Card } from "#web/components/card.tsx"

const t = scope(homes, "teams.homes.archived_staff")

const longDate = (date: CalendarDate): string => (date.endsWith("-01") ? `1er ${l(date, "%B %Y")}` : l(date, "long"))
const line = ({ name, gender, schoolName, archivedOn }: ArchivedStaffRow): string =>
  t(gender === "male" ? ".line.male" : ".line.female", { name, school: schoolName, date: longDate(archivedOn) })

/** « Directions retirées » : les plus récentes, chacune menant à la fiche de son établissement. */
export const ArchivedStaff = ({ shown, more }: TeamHomeModel["archivedStaff"]) => (
  <Card title={t(".title")} subtitle={t(".subtitle")} icon="user-minus" id="team_home_archived_staff" className="mb-5">
    <ul className="divide-y divide-line">
      {shown.map((row, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: liste figée, sans identifiant public d'une ligne
        <li key={index}>
          <A
            href={`/teams/schools/${row.schoolPublicId}`}
            className="flex min-h-tap items-center text-sm text-ink underline-offset-2 hover:underline"
          >
            {line(row)}
          </A>
        </li>
      ))}
    </ul>
    {more > 0 && (
      <p id="team_home_archived_staff_more" className="mt-2 text-sm text-mute">
        {t(".more", { count: more })}
      </p>
    )}
  </Card>
)
