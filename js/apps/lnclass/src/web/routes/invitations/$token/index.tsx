import { createFileRoute } from "@tanstack/react-router"
import { pathOf } from "#web/lib/load-screen.ts"
import { loadInvitation } from "#web/screens/identity/invitations/load.ts"
import { Invitation } from "#web/screens/identity/invitations/show.tsx"

export const Route = createFileRoute("/invitations/$token/")({
  loader: ({ location }) => loadInvitation(pathOf(location)),
  component: () => <Invitation token={Route.useParams().token} invitation={Route.useLoaderData()} />,
})
