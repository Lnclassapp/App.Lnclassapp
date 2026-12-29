import type { MouseEvent, ReactNode } from "react"
import type { StudyRoomRowModel } from "#contracts/classroom/study-rooms.ts"
import { Row } from "#web/components/screens.tsx"
import { studyRoomPath, studyRoomPreview, studyRoomTime } from "../study-room-helper.ts"

type RoomRowProps = {
  id?: string
  room: StudyRoomRowModel
  kind: "classe" | "privees"
  icon: ReactNode
  tint?: string
  folded: boolean
  onOpen: (event: MouseEvent, href: string) => void
}

/** `study_rooms/_room_row` : une salle, comme une discussion ; la ligne mène à l'onglet « Salle ». */
export function RoomRow({ room: { publicId, name, preview }, kind, onOpen, ...row }: RoomRowProps) {
  const href = `${studyRoomPath(kind, publicId)}/seances`
  const window = { "data-window-link": "" }
  return (
    <Row
      {...row}
      title={name}
      href={href}
      detail={preview && studyRoomPreview(preview)}
      trailing={
        preview && (
          <time dateTime={preview.at} className="text-sm text-mute" suppressHydrationWarning>
            {studyRoomTime(preview.at)}
          </time>
        )
      }
      link={{ ...window, onClick: (event) => onOpen(event, href) }}
    />
  )
}
