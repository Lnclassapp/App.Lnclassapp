import { createFileRoute } from "@tanstack/react-router"
import type { InvitationPreviewModel } from "#contracts/classroom/study-room-invitations.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { InvitationPreview } from "#web/screens/classroom/study-room-invitations/preview.tsx"
import type { Unavailable } from "#web/screens/classroom/study-room-invitations/unavailable.tsx"

export const Route = createFileRoute("/salle-de-revision/rejoindre/")({
  loader: ({ location }) => loadScreen<InvitationPreviewModel | Unavailable>(pathOf(location), { keepRefusals: true }),
  component: () => <InvitationPreview invitation={Route.useLoaderData()} />,
})
