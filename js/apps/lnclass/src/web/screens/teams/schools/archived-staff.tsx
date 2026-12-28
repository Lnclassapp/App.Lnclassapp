import type { ArchivedStaffRow } from "#contracts/teams/school-staff-restorations.ts"
import texts from "#i18n/generated/teams/school_staff.ts"
import { l, type Moment, scope, toDate } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"

const t = scope(texts, "teams.schools.archived_staff")

const day = (moment: Moment): string => {
  const date = toDate(moment)
  return date.getUTCDate() === 1 ? `1er ${l(date, "%B %Y")}` : l(date.toISOString().slice(0, 10), "long")
}

type Props = { schoolPublicId: string; rows: readonly ArchivedStaffRow[]; canRestore: boolean }

/** `teams/schools/_archived_staff` : « Directions retirées », la plus récente d'abord. */
export const ArchivedStaff = ({ schoolPublicId, rows, canRestore }: Props) => (
  <Card id="school_archived_staff" title={t(".title")} className="mt-5">
    <ul id="school_archived_staff_list" className="divide-y divide-line">
      {rows.map(({ publicId, name, gender, archivedAt, archivedByName, deletionDueAt }) => (
        <li key={publicId} id={`school_archived_staff_${publicId}`} className="flex min-h-tap items-center justify-between gap-3 py-3">
          <div className="min-w-0">
            <p className="truncate font-medium text-ink">{name}</p>
            <p className="text-xs text-mute">
              {t(`.line.${gender}`, { date: day(archivedAt), author: archivedByName })} ·{" "}
              {t(`.due.${gender}`, { date: day(deletionDueAt) })}
            </p>
          </div>
          {canRestore && (
            <ActionForm action={`/teams/schools/${schoolPublicId}/staff/${publicId}/restoration`}>
              <Button type="submit" variant="secondary" size="sm" aria-label={t(".restore_label", { name })}>
                {t(".restore")}
              </Button>
            </ActionForm>
          )}
        </li>
      ))}
    </ul>
  </Card>
)
