import { createFileRoute } from "@tanstack/react-router"
import type { EditRelayPointModel } from "#contracts/teams/billing/relay-points.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditRelayPoint } from "#web/screens/teams/billing/relay-points/edit.tsx"

export const Route = createFileRoute("/teams/points-relais/$public_id/edit/")({
  loader: ({ location }) => loadScreen<EditRelayPointModel>(pathOf(location)),
  component: () => <EditRelayPoint {...Route.useLoaderData()} />,
})
