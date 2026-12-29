import { createFileRoute } from "@tanstack/react-router"
import type { PrivateStudyRoomModel } from "#contracts/classroom/private-study-rooms.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { PrivateStudyRoom } from "#web/screens/classroom/private-study-rooms/show.tsx"

export const Route = createFileRoute("/salle-de-revision/privees/$public_id/")({
  loader: ({ location }) => loadScreen<PrivateStudyRoomModel>(pathOf(location)),
  component: () => <PrivateStudyRoom room={Route.useLoaderData()} />,
})
