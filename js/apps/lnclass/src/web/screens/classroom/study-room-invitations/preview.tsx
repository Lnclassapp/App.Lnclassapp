import { useState } from "react"
import type { InvitationPreviewModel } from "#contracts/classroom/study-room-invitations.ts"
import texts from "#i18n/generated/study_rooms.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { JOIN_STUDY_ROOM_PATH, STUDY_ROOMS_PATH } from "../study-room-helper.ts"
import { StudyRoomScreen } from "../study-rooms/screen.tsx"
import { isUnavailable, type Unavailable, UnavailableInvitation, useInShell } from "./unavailable.tsx"

const t = scope(texts, "classroom.study_room_invitations.preview")

/** « Rejoindre une salle privée » : confirmer un lien, ou saisir un code. */
export function InvitationPreview({ invitation }: { invitation: InvitationPreviewModel | Unavailable }) {
  const shell = useInShell()
  // Un code refusé à l'envoi montre la même page, jusqu'à la prochaine lecture de l'adresse.
  const [refused, setRefused] = useState<object | null>(null)
  if (isUnavailable(invitation) || refused === invitation) return <UnavailableInvitation shell={shell} />
  return (
    <StudyRoomScreen title={t(".title")} shell={shell} backHref={shell ? STUDY_ROOMS_PATH : null}>
      <ActionForm
        action={JOIN_STUDY_ROOM_PATH}
        className="space-y-4 rounded-card bg-white p-4"
        onFailure={({ status }) => status === 404 && setRefused(invitation)}
      >
        {invitation.code !== null ? (
          <input type="hidden" name="code" value={invitation.code} autoComplete="off" />
        ) : (
          <div>
            <label htmlFor="code" className="mb-1 block text-sm font-medium text-mute">
              {t(".code")}
            </label>
            <input
              type="text"
              id="code"
              name="code"
              required
              maxLength={48}
              autoComplete="off"
              className="block min-h-tap w-full rounded-ln border-0 bg-line px-3 text-ink"
            />
          </div>
        )}
        <Button type="submit" full>
          {t(invitation.guest ? ".guest" : ".join")}
        </Button>
      </ActionForm>
    </StudyRoomScreen>
  )
}
