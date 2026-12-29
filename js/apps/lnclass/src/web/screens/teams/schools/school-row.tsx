import type { SchoolRowModel } from "#contracts/teams/schools.ts"
import common from "#i18n/generated/shared/common.ts"
import crmTexts from "#i18n/generated/teams/crm/common.ts"
import pipeline from "#i18n/generated/teams/crm/pipeline.ts"
import schools from "#i18n/generated/teams/schools.ts"
import { scope } from "#i18n/index.ts"
import { A } from "#web/components/a.tsx"
import { Badge, type BadgeTone } from "#web/components/badge.tsx"
import { Dropdown, DropdownItem } from "#web/components/dropdown.tsx"
import { SCHOOLS_PATH, schoolStatusTone } from "./schools-parts.ts"

const t = scope(schools, "teams.schools.school_row")
const tCommon = scope(common, "school_types")
const tCrm = scope(crmTexts, "teams.crm.common")
const tPipeline = scope(pipeline, "teams.schools.school_row")

const StageBadge = ({ stage }: { stage: string }) => (
  <Badge tone={tCrm.dynamic(`.stage_tones.${stage}`) as BadgeTone} size="sm">
    {tCrm.dynamic(`.stages.${stage}`)}
  </Badge>
)

export function SchoolRow({ school }: { school: SchoolRowModel }) {
  const { publicId, name, sigle, status, crm } = school
  const path = `${SCHOOLS_PATH}/${publicId}`
  return (
    <tr id={`school_${publicId}`} className="align-middle">
      <td className="min-w-48 px-4 py-3">
        <A
          href={path}
          className="font-medium text-ink underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          {name}
        </A>
        {sigle && <span className="block text-xs text-mute">{sigle}</span>}
        {/* 390 px : l'étape passe sous le nom ; sa colonne prend le relais dès sm. */}
        {crm && (
          <span className="mt-1 block sm:hidden">
            <StageBadge stage={crm.stage} />
          </span>
        )}
      </td>
      <td className="px-4 py-3 whitespace-nowrap text-mute">{school.drenaName}</td>
      <td className="px-4 py-3 whitespace-nowrap">{tCommon.dynamic(`.${school.schoolType}`)}</td>
      <td className="px-4 py-3">{t.dynamic(`teams.schools.cycles.${school.cycle}`)}</td>
      <td className="px-4 py-3">
        <Badge tone={schoolStatusTone(status)} size="sm" dot>
          {tCommon.dynamic(`school_statuses.${status}`)}
        </Badge>
      </td>
      <td className="px-4 py-3 tabular-nums">{school.classroomsCount}</td>
      <td className="px-4 py-3 tabular-nums">{school.teachersCount}</td>
      {crm && (
        <>
          <td className="hidden px-4 py-3 whitespace-nowrap sm:table-cell">
            <StageBadge stage={crm.stage} />
          </td>
          <td className="hidden px-4 py-3 text-mute sm:table-cell">{crm.ownerName || tPipeline(".no_owner")}</td>
        </>
      )}
      <td className="sticky-actions px-4 py-3">
        <div className="flex justify-end">
          <Dropdown label={t(".actions", { name })} id={`school-actions-${publicId}`} fixed>
            <DropdownItem href={`${path}/edit`} icon="pencil-square" modal>
              {t(".edit")}
            </DropdownItem>
            {status !== "inactive" && (
              <DropdownItem href={`${path}/deactivation`} icon="no-symbol" modal>
                {t(".deactivate")}
              </DropdownItem>
            )}
            <DropdownItem href={`${path}/deletion`} icon="trash" tone="danger" modal>
              {t(".delete")}
            </DropdownItem>
          </Dropdown>
        </div>
      </td>
    </tr>
  )
}
