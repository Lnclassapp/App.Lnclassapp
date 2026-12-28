import type { TeacherHomeModel } from "#contracts/classroom/teacher-homes.ts"
import teacherHomes from "#i18n/generated/classroom/teacher_homes.ts"
import { l, scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { SubjectBadge } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Card } from "#web/components/card.tsx"

const t = scope(teacherHomes, "classroom.teacher_homes.pending_colleagues")

/** « Collègues en attente » : inscrits sans code dans l'établissement ; « Je confirme » se porte garant et retire la ligne. */
export function PendingColleagues({ schoolName: school, requests }: NonNullable<TeacherHomeModel["pendingColleagues"]>) {
  return (
    <Card title={t(".title")} subtitle={t(".subtitle", { school })} icon="hand-raised" id="pending_colleagues">
      <ul className="divide-y divide-line">
        {requests.map(({ publicId, name, materials, requestedOn }) => (
          <li key={publicId} id={`join_request_${publicId}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="font-medium text-ink">{name}</p>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-mute">
                {materials.map((material) => (
                  <SubjectBadge key={material.name} {...material} size="sm" />
                ))}
                <span>{t(".requested_on", { date: l(requestedOn, "long") })}</span>
              </div>
            </div>
            <ActionForm action={`/teachers/join-requests/${publicId}/vouch`}>
              <Button type="submit" variant="secondary" size="sm" icon="check" aria-label={t(".vouch_label", { name, school })}>
                {t(".vouch")}
              </Button>
            </ActionForm>
          </li>
        ))}
      </ul>
    </Card>
  )
}
