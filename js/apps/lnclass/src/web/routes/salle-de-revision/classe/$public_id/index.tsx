import { createFileRoute } from "@tanstack/react-router"
import type { ClassroomStudyRoomModel } from "#contracts/classroom/study-rooms.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ClassroomStudyRoom } from "#web/screens/classroom/study-rooms/classroom.tsx"

export const Route = createFileRoute("/salle-de-revision/classe/$public_id/")({
  loader: ({ location }) => loadScreen<ClassroomStudyRoomModel>(pathOf(location)),
  component: () => <ClassroomStudyRoom {...Route.useLoaderData()} />,
})
