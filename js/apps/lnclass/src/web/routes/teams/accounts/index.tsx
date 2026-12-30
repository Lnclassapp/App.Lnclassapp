import { createFileRoute } from "@tanstack/react-router"
import type { AccountLookupModel } from "#contracts/teams/account-lookups.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { AccountLookup } from "#web/screens/teams/account-lookups/show.tsx"

export const Route = createFileRoute("/teams/accounts/")({
  loader: ({ location }) => loadScreen<AccountLookupModel>(pathOf(location)),
  component: () => <AccountLookup {...Route.useLoaderData()} />,
})
