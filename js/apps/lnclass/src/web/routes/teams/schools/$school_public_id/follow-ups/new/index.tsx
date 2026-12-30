import { createFileRoute } from "@tanstack/react-router"
import type { NewFollowUpModel } from "#contracts/teams/crm/follow-ups.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewFollowUp } from "#web/screens/teams/crm/follow-ups/new.tsx"

export const Route = createFileRoute("/teams/schools/$school_public_id/follow-ups/new/")({
  loader: ({ location }) => loadScreen<NewFollowUpModel>(pathOf(location)),
  component: () => <NewFollowUp {...Route.useLoaderData()} />,
})
