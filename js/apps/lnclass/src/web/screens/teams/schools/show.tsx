import { lazyRouteComponent } from "@tanstack/react-router"
import { Suspense } from "react"
import type { AccountModel } from "#contracts/teams/crm/accounts.ts"
import type { SchoolModel, SchoolTeacherModel } from "#contracts/teams/schools.ts"
import schools from "#i18n/generated/teams/schools.ts"
import { scope } from "#i18n/index.ts"
import { Avatar } from "#web/components/avatar.tsx"
import { Badge, SubjectBadge } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Lazy } from "#web/components/lazy.tsx"
import { BackLink } from "#web/components/page-header.tsx"
import { EmptyState, LoadingState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { useBackHref } from "#web/lib/use-back-href.ts"
import { LevelClassrooms } from "../../shared/level-classrooms.tsx"
import { SchoolStaff } from "../../shared/school-staff.tsx"
import { ArchivedStaff } from "./archived-staff.tsx"
import { ClassroomGroup } from "./classroom-group.tsx"
import { SchoolHeader } from "./header.tsx"
import { JoinRequests } from "./join-requests.tsx"
import { SCHOOLS_PATH } from "./schools-parts.ts"

const t = scope(schools, "teams.schools.show")
/** Le suivi, lu après la page : son code aussi. */
const SchoolCrm = lazyRouteComponent(() => import("../crm/accounts/show.tsx"), "SchoolCrm")
const crmLoading = <LoadingState variant="skeleton" lines={4} />

/** La fiche d'un établissement. */
export function School(model: SchoolModel) {
  const { school, staff, joinRequests, teachers } = model
  const path = `${SCHOOLS_PATH}/${school.publicId}`
  return (
    <Shell title={school.name} navKey="schools">
      <BackLink label={t(".back")} href={useBackHref(SCHOOLS_PATH, SCHOOLS_PATH)} />
      <SchoolHeader school={school} />
      <div className="mb-6">
        <Button href={`/schools/${school.publicId}/posters`} target="_blank" rel="noopener" icon="printer" variant="secondary">
          {t(".posters")}
        </Button>
      </div>
      {model.canManageCrm && (
        <Lazy<AccountModel> id="school_crm" path={`${path}/follow-up`} loading={crmLoading}>
          {(account) => (
            <Suspense fallback={crmLoading}>
              <SchoolCrm {...account} />
            </Suspense>
          )}
        </Lazy>
      )}
      <div className="grid gap-8 lg:grid-cols-main-aside">
        <Classrooms {...model} />
        <section id="school_teachers" aria-labelledby="school_teachers_title" className="min-w-0">
          <div className="mb-8">
            <SchoolStaff
              staff={staff.staff}
              byCodeCount={staff.byCodeCount}
              codeCap={staff.codeCap}
              schoolType={school.schoolType}
              removeUrl={(publicId) => `${path}/staff/${publicId}`}
              positionUrl={staff.canChangePosition ? (publicId) => `${path}/staff/${publicId}/position/edit` : null}
            />
            {staff.archived.length > 0 ? (
              <ArchivedStaff schoolPublicId={school.publicId} rows={staff.archived} canRestore={staff.canRestore} />
            ) : (
              <div id="school_archived_staff" />
            )}
          </div>
          {joinRequests.length > 0 && <JoinRequests schoolPublicId={school.publicId} requests={joinRequests} />}
          <h2 id="school_teachers_title" className="mb-4 font-display text-xl font-medium">
            {t(".teachers", { count: teachers.length })}
          </h2>
          {teachers.length === 0 ? (
            <EmptyState title={t(".no_teachers")} description={t(".no_teachers_description")} icon="user-group" />
          ) : (
            <ul className="divide-y divide-line rounded-card border border-line bg-white shadow-card">
              {teachers.map((teacher, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: deux enseignants peuvent avoir le même nom
                <Teacher key={index} teacher={teacher} />
              ))}
            </ul>
          )}
        </section>
      </div>
    </Shell>
  )
}

function Classrooms({ school, classroomsCount, schoolYear, levelClassrooms, levels, archivesShown }: SchoolModel) {
  const path = `${SCHOOLS_PATH}/${school.publicId}/level-classrooms`
  return (
    <section id="school_classrooms" aria-labelledby="school_classrooms_title" className="min-w-0 space-y-8">
      <div>
        <h2 id="school_classrooms_title" className="font-display text-xl font-medium">
          {t(".classrooms", { count: classroomsCount })}
        </h2>
        <p className="mt-1 text-sm text-mute">{t(".school_year", { year: schoolYear })}</p>
      </div>
      <LevelClassrooms schoolStatus={school.status} rows={levelClassrooms} addUrl={path} removeUrl={(publicId) => `${path}/${publicId}`} />
      {levels.length === 0 ? (
        <EmptyState title={t(".no_classrooms")} description={t(".no_classrooms_description")} icon="academic-cap" />
      ) : (
        levels.map((level) => (
          <ClassroomGroup key={level.slug} level={level} schoolPublicId={school.publicId} archivesShown={archivesShown} />
        ))
      )}
    </section>
  )
}

function Teacher({ teacher: { name, materials, primary, joinedVia, referrerName } }: { teacher: SchoolTeacherModel }) {
  // Un parrain anonymisé n'est pas nommé.
  const via = joinedVia === "colleague" && referrerName === null ? "colleague_unnamed" : joinedVia
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Avatar name={name} size="sm" tone="teacher" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{name}</p>
        {via !== null && (
          <p className="text-xs text-mute">{t(".joined_via_line", { via: t.dynamic(`.joined_via.${via}`, { name: referrerName }) })}</p>
        )}
        <div className="mt-1 flex flex-wrap gap-1.5">
          {materials.map((material) => (
            <SubjectBadge key={material.name} {...material} size="sm" />
          ))}
          {!primary && <Badge size="sm">{t(".secondary_school")}</Badge>}
        </div>
      </div>
    </li>
  )
}
