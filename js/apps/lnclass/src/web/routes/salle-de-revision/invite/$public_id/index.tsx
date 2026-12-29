import { createFileRoute } from "@tanstack/react-router"
import type { GuestStudyRoomModel } from "#contracts/classroom/study-room-invitations.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { GuestStudyRoom } from "#web/screens/classroom/study-room-invitations/guest.tsx"
import type { Unavailable } from "#web/screens/classroom/study-room-invitations/unavailable.tsx"

export const Route = createFileRoute("/salle-de-revision/invite/$public_id/")({
  loader: ({ location }) => loadScreen<GuestStudyRoomModel | Unavailable>(pathOf(location), { keepRefusals: true }),
  component: () => <GuestStudyRoom room={Route.useLoaderData()} />,
})
