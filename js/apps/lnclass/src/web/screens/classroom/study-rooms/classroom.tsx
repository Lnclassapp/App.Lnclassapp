import type { ClassroomStudyRoomModel } from "#contracts/classroom/study-rooms.ts"
import texts from "#i18n/generated/study_rooms.ts"
import { l, scope } from "#i18n/index.ts"
import { Icon } from "#web/components/icon.tsx"
import { Group, Row } from "#web/components/screens.tsx"
import { STUDY_ROOMS_PATH, studyRoomPath } from "../study-room-helper.ts"
import { Activities } from "./activities.tsx"
import { StudyRoomScreen } from "./screen.tsx"

const t = scope(texts, "classroom.study_rooms.classroom")

/** La salle de la classe : sa prochaine séance, puis « Séances » et « Messages ». */
export const ClassroomStudyRoom = ({ publicId, name, next, sessionsCount, postsCount }: ClassroomStudyRoomModel) => (
  <StudyRoomScreen title={name} subtitle={t(".official")} backHref={STUDY_ROOMS_PATH}>
    {next && (
      <Group id="study_room_next" title={t(".next")} total={1}>
        <Row
          title={next.title}
          detail={l(next.startsAt, "short")}
          icon={<Icon name="clock" />}
          href={`${studyRoomPath("classe", publicId)}/seances/${next.publicId}`}
        />
      </Group>
    )}
    <Activities kind="classe" publicId={publicId} sessionsCount={sessionsCount} postsCount={postsCount} />
  </StudyRoomScreen>
)
