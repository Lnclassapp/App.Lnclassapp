import { createFileRoute } from "@tanstack/react-router"
import type { NewStaffInvitationModel } from "#contracts/teams/staff-invitations.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewStaffInvitation } from "#web/screens/teams/staff-invitations/new.tsx"

export const Route = createFileRoute("/teams/schools/$school_public_id/staff-invitations/new/")({
  loader: ({ location }) => loadScreen<NewStaffInvitationModel>(pathOf(location)),
  component: () => <NewStaffInvitation {...Route.useLoaderData()} />,
})
