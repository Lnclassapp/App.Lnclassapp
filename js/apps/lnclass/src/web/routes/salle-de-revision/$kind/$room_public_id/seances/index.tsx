import { createFileRoute } from "@tanstack/react-router"
import type { StudyRoomSessionsModel } from "#contracts/classroom/study-room-sessions.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { StudyRoomSessions } from "#web/screens/classroom/study-room-sessions/index.tsx"

export const Route = createFileRoute("/salle-de-revision/$kind/$room_public_id/seances/")({
  loader: ({ location }) => loadScreen<StudyRoomSessionsModel>(pathOf(location)),
  component: () => <StudyRoomSessions {...Route.useLoaderData()} />,
})
