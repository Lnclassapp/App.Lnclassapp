import { createFileRoute } from "@tanstack/react-router"
import type { AccountModel } from "#contracts/teams/crm/accounts.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { SchoolCrmPage } from "#web/screens/teams/crm/accounts/show.tsx"

export const Route = createFileRoute("/teams/schools/$school_public_id/follow-up/")({
  loader: ({ location }) => loadScreen<AccountModel>(pathOf(location)),
  component: () => <SchoolCrmPage {...Route.useLoaderData()} />,
})
