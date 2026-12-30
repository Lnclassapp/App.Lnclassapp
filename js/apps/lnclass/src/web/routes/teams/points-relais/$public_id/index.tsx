import { createFileRoute } from "@tanstack/react-router"
import type { RelayPointModel } from "#contracts/teams/billing/relay-points.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { RelayPoint } from "#web/screens/teams/billing/relay-points/show.tsx"

export const Route = createFileRoute("/teams/points-relais/$public_id/")({
  loader: ({ location }) => loadScreen<RelayPointModel>(pathOf(location)),
  component: () => <RelayPoint {...Route.useLoaderData()} />,
})
