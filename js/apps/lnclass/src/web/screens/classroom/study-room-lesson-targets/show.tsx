import type { StudyRoomLessonTargetsModel } from "#contracts/classroom/study-room-lesson-targets.ts"
import type { StudyRoomKind } from "#contracts/classroom/study-rooms.ts"
import texts from "#i18n/generated/study_room_activity.ts"
import { scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"
import { Group, Row } from "#web/components/screens.tsx"
import { REVEAL_LIMIT } from "#web/lib/reveal.ts"
import { newStudyRoomSessionPath, RowChevron } from "../study-room-sessions/lesson-picker.tsx"
import { StudyRoomScreen } from "../study-rooms/screen.tsx"

const t = scope(texts, "study_rooms")

/** Choisir la salle qui recevra la séance tirée d'une feuille de leçon. */
export function StudyRoomLessonTargets({ courseSlug, sheet, classrooms, privateRooms }: StudyRoomLessonTargetsModel) {
  const rows = (kind: StudyRoomKind, rooms: typeof classrooms, icon: "user-group" | "lock-closed") =>
    rooms.map(({ publicId, name }, index) => (
      <Row
        key={publicId}
        title={name}
        icon={<Icon name={icon} />}
        trailing={<RowChevron />}
        href={newStudyRoomSessionPath({ kind, publicId }, { course_slug: courseSlug, sheet })}
        folded={index >= REVEAL_LIMIT}
      />
    ))
  return (
    <StudyRoomScreen title={t(".add_to_class")} backHref={`/courses/${courseSlug}/feuilles/${sheet}`}>
      <Group id="study_room_targets" label={t(".add_to_class")} total={classrooms.length}>
        {classrooms.length === 0 && privateRooms.length === 0 && (
          <Row title={t(".no_targets")} icon={<Icon name="user-group" />} tint="bg-mist" />
        )}
        {rows("classe", classrooms, "user-group")}
      </Group>
      {privateRooms.length > 0 && (
        <Group id="study_room_private_targets" title={t(".private_targets")} total={privateRooms.length}>
          {rows("privees", privateRooms, "lock-closed")}
        </Group>
      )}
    </StudyRoomScreen>
  )
}
