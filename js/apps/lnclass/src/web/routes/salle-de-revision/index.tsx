import { createFileRoute } from "@tanstack/react-router"
import type { StudyRoomsModel } from "#contracts/classroom/study-rooms.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { StudyRooms } from "#web/screens/classroom/study-rooms/show.tsx"

export const Route = createFileRoute("/salle-de-revision/")({
  loader: ({ location }) => loadScreen<StudyRoomsModel>(pathOf(location)),
  component: () => <StudyRooms {...Route.useLoaderData()} />,
})
