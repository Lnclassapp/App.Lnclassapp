import { createFileRoute } from "@tanstack/react-router"
import type { InteractionFormModel } from "#contracts/teams/crm/dictations.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewInteraction } from "#web/screens/teams/crm/interactions/new.tsx"

export const Route = createFileRoute("/teams/schools/$school_public_id/interactions/new/")({
  loader: ({ location }) => loadScreen<InteractionFormModel>(pathOf(location)),
  component: () => <NewInteraction {...Route.useLoaderData()} />,
})
