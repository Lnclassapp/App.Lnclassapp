import type { StudyRoomKind } from "#contracts/classroom/study-rooms.ts"
import texts from "#i18n/generated/study_room_activity.ts"
import { scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"
import { Group, Row } from "#web/components/screens.tsx"
import { studyRoomPath } from "../study-room-helper.ts"

const t = scope(texts, "study_rooms")

/** Le nombre d'une ligne, seulement s'il y en a, puis le chevron. */
const EndOfRow = ({ count }: { count: number }) => (
  <span className="flex items-center">
    {count > 0 && <span className="mr-2 text-base font-medium text-ink tabular-nums">{count}</span>}
    <span className="text-mute">
      <Icon name="chevron-right" variant="mini" />
    </span>
  </span>
)

type ActivitiesProps = { kind: StudyRoomKind; publicId: string; sessionsCount?: number; postsCount?: number }

/** `study_rooms/_activities` : les deux portes d'une salle, « Séances » et « Messages ». */
export function Activities({ kind, publicId, sessionsCount = 0, postsCount = 0 }: ActivitiesProps) {
  const path = studyRoomPath(kind, publicId)
  return (
    <Group id="study_room_activities" label={t(".activity")} total={0}>
      <Row
        title={t(".sessions")}
        href={`${path}/seances`}
        icon={<Icon name="calendar-days" />}
        trailing={<EndOfRow count={sessionsCount} />}
      />
      <Row
        title={t(".recreation")}
        href={`${path}/recre`}
        icon={<Icon name="chat-bubble-left-right" />}
        tint="bg-tint-green"
        trailing={<EndOfRow count={postsCount} />}
      />
    </Group>
  )
}
