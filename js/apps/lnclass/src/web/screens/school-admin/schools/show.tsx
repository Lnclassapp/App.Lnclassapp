import type { ActivityModel } from "#contracts/school-admin/activities.ts"
import type { DirectionSchoolModel } from "#contracts/school-admin/schools.ts"
import schools from "#i18n/generated/school_admin/schools.ts"
import common from "#i18n/generated/shared/common.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { Lazy } from "#web/components/lazy.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { ErrorState } from "#web/components/states.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { LevelClassrooms } from "#web/screens/shared/level-classrooms.tsx"
import { SchoolStaff } from "#web/screens/shared/school-staff.tsx"
import { Activity } from "../activities/activity.tsx"
import { RankNote } from "../shared/rank-note.tsx"
import { Link } from "./link.tsx"

const t = scope(schools, "school_admin.schools.show")
const types = scope(common, "school_types")
const PATH = "/school-admin/school"

/** « Établissement » : inviter les enseignants, la direction, les classes par niveau, l'activité récente. */
export function School({ school }: { school: DirectionSchoolModel }) {
  const { name, type, status, link, rankNote, structureManageable, levelClassrooms } = school
  const isActive = status === "active"
  return (
    <Shell title={t(".page_title")} navKey="school">
      <PageHeader title={name} subtitle={types(`.${type}`)} />
      {!isActive && (
        <p id="school_inactive_notice" className="-mt-2 mb-6 text-sm text-warning">
          {t(".inactive")}
        </p>
      )}
      <div className="mb-6">
        <Button href="/school-admin/posters" target="_blank" rel="noopener" icon="printer" variant="secondary">
          {t(".posters")}
        </Button>
      </div>
      <RankNote note={rankNote} />
      <div className="space-y-8">
        <Card id="school_link" title={t(".link_title")} subtitle={t(".link_subtitle")}>
          <Link link={link} />
        </Card>
        <SchoolStaff
          staff={school.staff}
          byCodeCount={school.byCodeCount}
          codeCap={school.codeCap}
          schoolType={type}
          newcomer={school.newcomer}
          removeUrl={isActive ? (publicId) => `${PATH}/staff/${publicId}` : null}
        />
        <LevelClassrooms
          schoolStatus={status}
          rows={levelClassrooms}
          addUrl={`${PATH}/level-classrooms`}
          removeUrl={(publicId) => `${PATH}/level-classrooms/${publicId}`}
          removeWhenInactive={false}
          manageable={structureManageable}
        />
        <Card id="direction_home_activity" title={t(".activity.title")} subtitle={t(".activity.subtitle")} icon="bolt">
          <Lazy<ActivityModel>
            id="direction_home_activity_feed"
            path="/school-admin/activity"
            error={() => <ErrorState retryHref="/school-admin/classrooms" />}
          >
            {(activity) => <Activity {...activity} />}
          </Lazy>
        </Card>
      </div>
    </Shell>
  )
}
