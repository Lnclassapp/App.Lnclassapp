import { createFileRoute } from "@tanstack/react-router"
import type { NewAccountDeletionModel } from "#contracts/teams/account-deletions.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewAccountDeletion } from "#web/screens/teams/account-deletions/new.tsx"

export const Route = createFileRoute("/teams/accounts/$user_public_id/deletion/new/")({
  loader: ({ location }) => loadScreen<NewAccountDeletionModel>(pathOf(location)),
  component: () => <NewAccountDeletion {...Route.useLoaderData()} />,
})
