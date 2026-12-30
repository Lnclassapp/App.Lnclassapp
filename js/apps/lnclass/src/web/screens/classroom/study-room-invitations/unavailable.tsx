import texts from "#i18n/generated/study_rooms.ts"
import { scope } from "#i18n/index.ts"
import { Button } from "#web/components/button.tsx"
import type { Errors } from "#web/lib/api.ts"
import { useShell } from "#web/lib/shell-context.tsx"
import { JOIN_STUDY_ROOM_PATH, STUDY_ROOMS_PATH } from "../study-room-helper.ts"
import { StudyRoomScreen } from "../study-rooms/screen.tsx"

const t = scope(texts, "classroom.study_room_invitations.unavailable")

/** Le 404 de ces adresses : la page dit que l'invitation n'est plus là. */
export type Unavailable = { errors: Errors }
export const isUnavailable = (model: object): model is Unavailable => "errors" in model

/** `in_shell?` : une personne connectée, sauf un enseignant qui n'a pas encore d'établissement. */
export function useInShell(): boolean {
  const { user, teacherSchools } = useShell()
  return user !== null && (user.role !== "teacher" || teacherSchools.some(({ current }) => current))
}

export const UnavailableInvitation = ({ shell }: { shell: boolean }) => (
  <StudyRoomScreen title={t(".title")} shell={shell} backHref={shell ? STUDY_ROOMS_PATH : null}>
    <div className="rounded-card bg-white p-4">
      <Button href={JOIN_STUDY_ROOM_PATH} variant="secondary" full>
        {t(".back")}
      </Button>
    </div>
  </StudyRoomScreen>
)
