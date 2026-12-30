import { createFileRoute } from "@tanstack/react-router"
import type { RelayPointsModel } from "#contracts/teams/billing/relay-points.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { RelayPoints } from "#web/screens/teams/billing/relay-points/index.tsx"

export const Route = createFileRoute("/teams/points-relais/")({
  loader: ({ location }) => loadScreen<RelayPointsModel>(pathOf(location)),
  component: () => <RelayPoints {...Route.useLoaderData()} />,
})
