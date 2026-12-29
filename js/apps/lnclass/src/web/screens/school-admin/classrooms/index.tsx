import type { CalendarDate } from "@lnclass/domain/shared/calendar-date"
import type { ArrivalModel, DirectionClassroomsModel } from "#contracts/school-admin/classrooms.ts"
import classrooms from "#i18n/generated/school_admin/classrooms.ts"
import { l, scope } from "#i18n/index.ts"
import { InstallBanner } from "#web/components/install-banner.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { ErrorState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { firstName } from "#web/lib/shell.ts"
import { useShellUser } from "#web/lib/shell-context.tsx"
import { Carousel } from "#web/screens/communication/messages/carousel.tsx"
import { Adoption } from "./adoption.tsx"
import { Figures } from "./figures.tsx"
import { Levels } from "./levels.tsx"
import { StudentSearch } from "./student-search.tsx"
import { Watch } from "./watch.tsx"

const t = scope(classrooms, "school_admin.classrooms.index")

/** L'accueil de la direction ; si les chiffres n'ont pas pu être lus, les arrivées et la recherche d'élève restent là. */
export function Index({ home, arrivals, announcements }: DirectionClassroomsModel) {
  const user = useShellUser()
  const subtitle = home && t(".subtitle", { school: home.schoolName, from: l(home.from, "%-d %b"), to: l(home.to, "%-d %b") })
  return (
    <Shell title={t(".page_title")} navKey="home">
      <PageHeader title={t(".greeting", { name: firstName(user) })} subtitle={subtitle} />
      {arrivals.length > 0 && <Arrivals arrivals={arrivals} />}
      <div className="grid gap-5">
        {home ? (
          <>
            <Adoption adoption={home.adoption} />
            <Figures figures={home.figures} />
            <Levels levels={home.levels} />
            <Watch alerts={home.alerts} />
            {announcements.anyReadable && <Carousel carousel={announcements} dismissible={false} />}
          </>
        ) : (
          <ErrorState
            title={t(".error.title")}
            message={t(".error.message")}
            retryHref="/school-admin/classrooms"
            retryLabel={t(".error.retry")}
          />
        )}
        <StudentSearch />
      </div>
      {/* biome-ignore lint/a11y/useValidAriaRole: le rôle du compte, pas un rôle ARIA */}
      <InstallBanner role="school_admin" />
    </Shell>
  )
}

/** Le premier du mois s'écrit « 1er » (UDR-0056). */
const dayOf = (date: CalendarDate): string => (date.endsWith("-01") ? `1er ${l(date, "%B %Y")}` : l(date, "long"))
const viaOf = (joinedVia: string): string => (joinedVia === "code" ? t(".arrivals.via.code") : t(".arrivals.via.invitation"))

const Arrivals = ({ arrivals }: { arrivals: ArrivalModel[] }) => (
  <div id="staff_arrivals" role="status" className="mb-6 rounded-ln bg-school/10 px-4 py-3 text-sm text-ink">
    {arrivals.map(({ name, joinedVia, joinedOn }) => (
      <p key={`${name} ${joinedOn}`}>{t(".arrivals.line", { name, date: dayOf(joinedOn), via: viaOf(joinedVia) })}</p>
    ))}
  </div>
)
