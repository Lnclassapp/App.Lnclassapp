import type { ReferentialModel } from "#contracts/teams/referentials.ts"
import studyRooms from "#i18n/generated/study_rooms.ts"
import referentials from "#i18n/generated/teams/referentials.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import { PageHeader } from "#web/components/page-header.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { Holidays } from "./holidays.tsx"
import { Summary } from "./summary.tsx"

const t = scope(referentials, "teams.referentials.show")
const tPilot = scope(studyRooms, "teams.study_room_pilots.show")

/** La page « Référentiel » de l'équipe : tuiles, structure scolaire, vacances scolaires. */
export const Referential = (model: ReferentialModel) => (
  <Shell title={t(".page_title")} navKey="referential">
    <PageHeader title={t(".title")} subtitle={t(".subtitle")} />
    {model.canManagePilot && (
      <div className="mb-4">
        <Button href="/teams/study-room-pilot" variant="secondary">
          {tPilot(".title")}
        </Button>
      </div>
    )}
    <Summary {...model} />
    <Holidays holidays={model.holidays} />
  </Shell>
)
