import type { ArchivedStaffRow } from "#contracts/teams/school-staff-restorations.ts"
import texts from "#i18n/generated/teams/school_staff.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"
import { longDay } from "#web/lib/long-day.ts"

const t = scope(texts, "teams.schools.archived_staff")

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
              {t(`.line.${gender}`, { date: longDay(archivedAt), author: archivedByName })} ·{" "}
              {t(`.due.${gender}`, { date: longDay(deletionDueAt) })}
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
