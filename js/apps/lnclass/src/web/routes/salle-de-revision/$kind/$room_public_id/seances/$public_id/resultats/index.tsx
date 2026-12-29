import { createFileRoute } from "@tanstack/react-router"
import type { StudyRoomResultsModel } from "#contracts/classroom/study-room-results.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { StudyRoomResults } from "#web/screens/classroom/study-room-results/show.tsx"

export const Route = createFileRoute("/salle-de-revision/$kind/$room_public_id/seances/$public_id/resultats/")({
  loader: ({ location }) => loadScreen<StudyRoomResultsModel>(pathOf(location)),
  component: () => <StudyRoomResults results={Route.useLoaderData()} />,
})
