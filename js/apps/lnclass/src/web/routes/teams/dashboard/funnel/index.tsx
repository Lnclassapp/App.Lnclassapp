import { createFileRoute } from "@tanstack/react-router"
import type { FunnelsModel } from "#contracts/teams/cockpit/funnels.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ShowFunnels } from "#web/screens/teams/cockpit/funnels/show.tsx"

export const Route = createFileRoute("/teams/dashboard/funnel/")({
  loaderDeps: ({ search }) => search,
  loader: ({ location }) => loadScreen<FunnelsModel>(pathOf(location)),
  component: () => <ShowFunnels {...Route.useLoaderData()} />,
})
