import { createFileRoute } from "@tanstack/react-router"
import type { StudyRoomPilotsModel } from "#contracts/teams/study-room-pilots.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { StudyRoomPilots } from "#web/screens/teams/study-room-pilots/show.tsx"

export const Route = createFileRoute("/teams/study-room-pilot/")({
  loader: ({ location }) => loadScreen<StudyRoomPilotsModel>(pathOf(location)),
  component: () => <StudyRoomPilots {...Route.useLoaderData()} />,
})
