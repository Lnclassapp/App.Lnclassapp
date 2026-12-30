import { createFileRoute } from "@tanstack/react-router"
import type { StudyRoomSessionModel } from "#contracts/classroom/study-room-sessions.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { StudyRoomSession } from "#web/screens/classroom/study-room-sessions/show.tsx"

export const Route = createFileRoute("/salle-de-revision/$kind/$room_public_id/seances/$public_id/")({
  loader: ({ location }) => loadScreen<StudyRoomSessionModel>(pathOf(location)),
  component: () => <StudyRoomSession session={Route.useLoaderData()} />,
})
