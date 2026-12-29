import { createFileRoute } from "@tanstack/react-router"
import type { NewStudyRoomSessionModel } from "#contracts/classroom/study-room-sessions.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewStudyRoomSession } from "#web/screens/classroom/study-room-sessions/new.tsx"

export const Route = createFileRoute("/salle-de-revision/$kind/$room_public_id/seances/nouvelle/")({
  loaderDeps: ({ search }) => ({ search }),
  loader: ({ location }) => loadScreen<NewStudyRoomSessionModel>(pathOf(location)),
  component: () => <NewStudyRoomSession model={Route.useLoaderData()} />,
})
