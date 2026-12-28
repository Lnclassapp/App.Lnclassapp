import { createFileRoute } from "@tanstack/react-router"
import type { NewRelayPointModel } from "#contracts/teams/billing/relay-points.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewRelayPoint } from "#web/screens/teams/billing/relay-points/new.tsx"

export const Route = createFileRoute("/teams/points-relais/new/")({
  loader: ({ location }) => loadScreen<NewRelayPointModel>(pathOf(location)),
  component: () => <NewRelayPoint {...Route.useLoaderData()} />,
})
