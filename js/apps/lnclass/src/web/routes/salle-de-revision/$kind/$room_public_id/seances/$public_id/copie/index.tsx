import { createFileRoute } from "@tanstack/react-router"
import type { StudyRoomCopyModel } from "#contracts/classroom/study-room-copies.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { StudyRoomCopy } from "#web/screens/classroom/study-room-copies/show.tsx"

export const Route = createFileRoute("/salle-de-revision/$kind/$room_public_id/seances/$public_id/copie/")({
  loader: ({ location }) => loadScreen<StudyRoomCopyModel>(pathOf(location)),
  component: () => <StudyRoomCopy copy={Route.useLoaderData()} />,
})
