import type { GuestStudyRoomModel } from "#contracts/classroom/study-room-invitations.ts"
import texts from "#i18n/generated/study_rooms.ts"
import { scope } from "#i18n/index.ts"
import { Activities } from "../study-rooms/activities.tsx"
import { StudyRoomScreen } from "../study-rooms/screen.tsx"
import { isUnavailable, type Unavailable, UnavailableInvitation } from "./unavailable.tsx"

const t = scope(texts, "classroom.study_room_invitations.guest")

/** L'entrée de l'enseignant invité, sans compte : la seule salle de son invitation. */
export const GuestStudyRoom = ({ room }: { room: GuestStudyRoomModel | Unavailable }) =>
  isUnavailable(room) ? (
    <UnavailableInvitation shell={false} />
  ) : (
    <StudyRoomScreen title={room.name} subtitle={t(".role", { name: room.guestName })} shell={false}>
      <Activities kind="invite" publicId={room.publicId} />
    </StudyRoomScreen>
  )
