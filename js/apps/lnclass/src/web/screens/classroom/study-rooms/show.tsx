import type { StudyRoomsModel } from "#contracts/classroom/study-rooms.ts"
import texts from "#i18n/generated/study_rooms.ts"
import { scope } from "#i18n/index.ts"
import { ActionForm } from "#web/components/action-form.tsx"
import { Button } from "#web/components/button.tsx"
import { Icon } from "#web/components/icon.tsx"
import { Modal } from "#web/components/modal.tsx"
import { Group, Row } from "#web/components/screens.tsx"
import { Shell } from "#web/layouts/shell.tsx"
import { REVEAL_LIMIT } from "#web/lib/reveal.ts"
import { useShellUser } from "#web/lib/shell-context.tsx"
import { JOIN_STUDY_ROOM_PATH } from "../study-room-helper.ts"
import { useStudyRoomWindow } from "../use-study-room-window.ts"
import { RoomRow } from "./room-row.tsx"
import { STUDY_ROOM_WINDOW, StudyRoomWindow } from "./window.tsx"

const t = scope(texts, "classroom.study_rooms.show")

/** « Révisions » : la classe et les salles privées, comme une liste de discussions. */
export function StudyRooms({ classrooms, privateRooms }: StudyRoomsModel) {
  const student = useShellUser().role === "student"
  const window = useStudyRoomWindow(STUDY_ROOM_WINDOW)
  return (
    <Shell title={t(".title")} wave>
      <div className="min-h-dvh min-w-0 bg-mist pb-28 lg:min-h-screen">
        <div className="mx-auto w-full max-w-180 space-y-6 px-gutter pt-4 lg:px-8 lg:pt-8">
          <h1 className="text-2xl leading-tight font-medium text-balance text-ink">{t(".title")}</h1>
          {classrooms.length > 0 && (
            <Group id="study_room_classrooms" title={t(".classrooms", { count: classrooms.length })} total={classrooms.length}>
              {classrooms.map((room, index) => (
                <RoomRow
                  key={room.publicId}
                  id={`study_room_classroom_${room.publicId}`}
                  room={room}
                  kind="classe"
                  icon={<Icon name="user-group" />}
                  folded={index >= REVEAL_LIMIT}
                  onOpen={window.open}
                />
              ))}
            </Group>
          )}
          {privateRooms.length > 0 && (
            <Group id="study_room_private" title={t(".private_rooms")} total={privateRooms.length}>
              {privateRooms.map((room, index) => (
                <RoomRow
                  key={room.publicId}
                  room={room}
                  kind="privees"
                  icon={<Icon name="lock-closed" />}
                  tint="bg-tint-lilac"
                  folded={index >= REVEAL_LIMIT}
                  onOpen={window.open}
                />
              ))}
            </Group>
          )}
          {student && (
            <Group id="study_room_join" label={t(".join")} total={0}>
              <Row
                title={t(".join")}
                href={JOIN_STUDY_ROOM_PATH}
                icon={<Icon name="key" />}
                tint="bg-tint-green"
                trailing={
                  <span className="text-mute">
                    <Icon name="chevron-right" variant="mini" />
                  </span>
                }
              />
            </Group>
          )}
        </div>
        <StudyRoomWindow {...window} />
      </div>
      {student && classrooms.length > 0 && <CreateRoom />}
    </Shell>
  )
}

const DIALOG = "study_room_create_dialog"

/** Le bouton flottant « + » et la fenêtre « Nouvelle salle ». */
const CreateRoom = () => (
  <Modal
    title={t(".new_room")}
    id={DIALOG}
    size="sm"
    placement="phone_full"
    opener={(open) => (
      <button
        type="button"
        id="study_room_create_fab"
        aria-label={t(".create")}
        aria-haspopup="dialog"
        aria-controls={DIALOG}
        onClick={open}
        className="fixed right-5 bottom-6 z-30 grid size-14 cursor-pointer place-items-center rounded-card bg-brand text-on-brand shadow-lift transition active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <Icon name="plus" size="xl" />
      </button>
    )}
  >
    <ActionForm action="/salle-de-revision/privees" className="space-y-3">
      <label htmlFor="name" className="block text-sm font-medium text-mute">
        {t(".name")}
      </label>
      <input
        type="text"
        id="name"
        name="name"
        required
        maxLength={80}
        className="block min-h-tap w-full rounded-ln border-0 bg-line px-3 text-ink"
      />
      <Button type="submit" icon="plus" full>
        {t(".create")}
      </Button>
    </ActionForm>
  </Modal>
)
