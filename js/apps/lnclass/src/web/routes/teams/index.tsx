import { createFileRoute } from "@tanstack/react-router"
import type { TeamHomeModel } from "#contracts/teams/homes.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { TeamHome } from "#web/screens/teams/homes/show.tsx"

export const Route = createFileRoute("/teams/")({
  loader: ({ location }) => loadScreen<TeamHomeModel>(pathOf(location)),
  component: () => <TeamHome {...Route.useLoaderData()} />,
})
