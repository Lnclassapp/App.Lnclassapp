import { createFileRoute } from "@tanstack/react-router"
import type { NewDeletionRequestModel } from "#contracts/teams/deletion-requests.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewDeletionRequest } from "#web/screens/teams/deletion-requests/new.tsx"

export const Route = createFileRoute("/teams/accounts/$user_public_id/deletion-request/new/")({
  loader: ({ location }) => loadScreen<NewDeletionRequestModel>(pathOf(location)),
  component: () => <NewDeletionRequest {...Route.useLoaderData()} />,
})
