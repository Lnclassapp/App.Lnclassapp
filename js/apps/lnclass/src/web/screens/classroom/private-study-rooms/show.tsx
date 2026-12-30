import { type ReactNode, useContext, useState } from "react"
import type { IssuedInvitationModel, PrivateRoomMember, PrivateStudyRoomModel } from "#contracts/classroom/private-study-rooms.ts"
import texts from "#i18n/generated/study_rooms.ts"
import { l, scope } from "#i18n/index.ts"
import { ActionForm, ButtonTo } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Group, Unfolded } from "#web/components/screens.tsx"
import { REVEAL_LIMIT } from "#web/lib/reveal.ts"
import { STUDY_ROOMS_PATH, studyRoomPath } from "../study-room-helper.ts"
import { Activities } from "../study-rooms/activities.tsx"
import { StudyRoomScreen } from "../study-rooms/screen.tsx"
import { IssuedInvitation } from "./issued.tsx"

const t = scope(texts, "classroom.private_study_rooms.show")
const GESTURE = "min-h-tap px-2 text-sm text-brand-strong"

/** Une salle privée : ses activités, ses membres et, pour qui la gère, ses invitations. */
export function PrivateStudyRoom({ room }: { room: PrivateStudyRoomModel }) {
  // L'invitation créée prend la place de l'écran ; elle disparaît dès que la salle est relue.
  const [issued, setIssued] = useState<{ invitation: IssuedInvitationModel; over: PrivateStudyRoomModel } | null>(null)
  const path = studyRoomPath("privees", room.publicId)
  if (issued?.over === room) return <IssuedInvitation {...issued.invitation} backHref={path} />
  return (
    <StudyRoomScreen title={room.name} subtitle={t(".private_room")} backHref={STUDY_ROOMS_PATH}>
      <Activities kind="privees" publicId={room.publicId} />
      <Group id="room-members" title={t(".members")} total={room.members.length + 1}>
        <Item index={0} className="flex min-h-tap items-center gap-3 px-4 py-2.5">
          <Label name={room.ownerName} detail={t(".owner")} />
        </Item>
        {room.members.map((member, index) => (
          <Item key={member.publicId ?? index} index={index + 1} className={MANAGED}>
            <Label name={member.name} detail={member.admin && t(".admin")} />
            {member.publicId !== null && (
              <MemberGestures member={member} path={`${path}/membres/${member.publicId}`} owner={room.isOwner} />
            )}
          </Item>
        ))}
      </Group>
      {room.canManage && <Invite action={`${path}/invitations`} onIssued={(invitation) => setIssued({ invitation, over: room })} />}
      {room.invitations.length > 0 && (
        <Group id="room-invitations" title={t(".invitations")} total={room.invitations.length}>
          {room.invitations.map(({ publicId, guestName, expiresAt }, index) => (
            <Item key={publicId} index={index} className={MANAGED}>
              <Label name={guestName ?? t(".student_link")} detail={t(".expires", { date: l(expiresAt.slice(0, 10)) })} />
              <ButtonTo action={`${path}/invitations/${publicId}`} method="delete" confirm={t(".revoke_confirm")} className={GESTURE}>
                {t(".revoke")}
              </ButtonTo>
            </Item>
          ))}
        </Group>
      )}
    </StudyRoomScreen>
  )
}

const MANAGED = "flex min-h-tap flex-wrap items-center justify-between gap-x-3 px-4 py-2"

function Item({ index, className, children }: { index: number; className: string; children: ReactNode }) {
  const unfolded = useContext(Unfolded)
  return (
    <li className={className} hidden={index >= REVEAL_LIMIT && !unfolded}>
      {children}
    </li>
  )
}

const Label = ({ name, detail }: { name: string; detail: string | false }) => (
  <span className="min-w-0 flex-1">
    <span className="block text-base font-medium text-ink">{name}</span>
    {detail && <span className="block text-sm text-mute">{detail}</span>}
  </span>
)

/** Seul le créateur nomme les admins ; un admin peut retirer un membre. */
const MemberGestures = ({ member, path, owner }: { member: PrivateRoomMember; path: string; owner: boolean }) => (
  <div className="flex flex-wrap items-center">
    {owner && (
      <ButtonTo action={path} method="patch" body={{ operation: member.admin ? "demote" : "promote" }} className={GESTURE}>
        {t(member.admin ? ".demote" : ".promote")}
      </ButtonTo>
    )}
    <ButtonTo action={path} method="patch" body={{ operation: "remove" }} confirm={t(".remove_confirm")} className={GESTURE}>
      {t(".remove")}
    </ButtonTo>
  </div>
)

function Invite({ action, onIssued }: { action: string; onIssued: (invitation: IssuedInvitationModel) => void }) {
  // Un nom refusé répond par une redirection et son message ; seule une invitation créée se montre.
  const issue = (reply: IssuedInvitationModel | { redirect: string }) => {
    if (!("link" in reply)) return true
    onIssued(reply)
    return false
  }
  return (
    <section className="space-y-3 rounded-card bg-white p-4" aria-label={t(".invitations")}>
      <ActionForm action={action} onSuccess={issue}>
        <input type="hidden" name="role" value="student" autoComplete="off" />
        <Button type="submit" variant="secondary" full>
          {t(".invite_student")}
        </Button>
      </ActionForm>
      <ActionForm action={action} className="space-y-3" onSuccess={issue}>
        <input type="hidden" name="role" value="teacher" autoComplete="off" />
        <div>
          <label htmlFor="guest_name" className="mb-1 block text-sm font-medium text-mute">
            {t(".guest_name")}
          </label>
          <input
            type="text"
            id="guest_name"
            name="guest_name"
            required
            maxLength={80}
            className="block min-h-tap w-full rounded-ln border-0 bg-line px-3 text-ink"
          />
        </div>
        <Button type="submit" variant="secondary" full>
          {t(".invite_teacher")}
        </Button>
      </ActionForm>
    </section>
  )
}
