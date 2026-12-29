import type { JoinRequestModel } from "#contracts/teams/schools.ts"
import texts from "#i18n/generated/teams/join_requests.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Avatar } from "#web/components/avatar.tsx"
import { SubjectBadge } from "#web/components/badge.tsx"
import { Button } from "#web/components/button.tsx"
import { Modal, ModalClose } from "#web/components/modal.tsx"
import { longDay } from "#web/lib/long-day.ts"
import { SCHOOLS_PATH } from "./schools-parts.ts"

const t = scope(texts, "teams.schools.join_requests")

/** « 05 01 02 03 04 » */
const pairs = (contact: string | null): string => (contact?.match(/\d{1,2}/g) ?? []).join(" ")

type Props = { schoolPublicId: string; requests: readonly JoinRequestModel[] }

/** « Enseignants en attente » : inscrits sans code. */
export const JoinRequests = ({ schoolPublicId, requests }: Props) => (
  <section id="school_join_requests" aria-labelledby="school_join_requests_title" className="mb-8">
    <h2 id="school_join_requests_title" className="font-display text-xl font-medium">
      {t(".title", { count: requests.length })}
    </h2>
    <p className="mt-1 mb-4 text-sm text-mute">{t(".hint")}</p>
    <ul className="divide-y divide-line rounded-card border border-line bg-white shadow-card">
      {requests.map((request) => (
        <Request key={request.publicId} request={request} action={`${SCHOOLS_PATH}/${schoolPublicId}/join-requests/${request.publicId}`} />
      ))}
    </ul>
  </section>
)

function Request({ request, action }: { request: JoinRequestModel; action: string }) {
  const { publicId, name, contact, materials, createdAt } = request
  const dialog = `reject-join-request-${publicId}`
  return (
    <li id={`join_request_${publicId}`} className="space-y-3 px-4 py-3">
      <div className="flex items-center gap-3">
        <Avatar name={name} size="sm" tone="teacher" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="text-xs text-mute tabular-nums">{pairs(contact)}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-mute">
        {materials.map((material) => (
          <SubjectBadge key={material.name} {...material} size="sm" />
        ))}
        <span>{t(".requested_on", { date: longDay(createdAt) })}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        <ActionForm action={action} method="patch">
          <input type="hidden" name="decision" value="approve" />
          <Button type="submit" size="sm" icon="check" aria-label={t(".approve_label", { name })}>
            {t(".approve")}
          </Button>
        </ActionForm>
        <Modal
          title={t(".reject_title", { name })}
          id={dialog}
          size="sm"
          trigger={t(".reject")}
          triggerIcon="x-mark"
          footer={
            <>
              <ModalClose variant="secondary">{t(".cancel")}</ModalClose>
              <Button type="submit" variant="danger" form={`${dialog}-form`}>
                {t(".confirm_reject")}
              </Button>
            </>
          }
        >
          <ActionForm action={action} method="patch" id={`${dialog}-form`}>
            <input type="hidden" name="decision" value="reject" />
            <p className="text-sm text-mute">{t(".reject_warning")}</p>
          </ActionForm>
        </Modal>
      </div>
    </li>
  )
}
