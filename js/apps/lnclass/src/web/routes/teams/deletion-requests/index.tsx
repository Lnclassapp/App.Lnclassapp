import { createFileRoute } from "@tanstack/react-router"
import type { DeletionRequestsModel } from "#contracts/teams/deletion-requests.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { DeletionRequests } from "#web/screens/teams/deletion-requests/index.tsx"

export const Route = createFileRoute("/teams/deletion-requests/")({
  loader: ({ location }) => loadScreen<DeletionRequestsModel>(pathOf(location)),
  component: () => <DeletionRequests {...Route.useLoaderData()} />,
})
