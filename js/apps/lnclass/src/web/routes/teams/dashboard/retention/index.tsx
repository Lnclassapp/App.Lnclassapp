import { createFileRoute } from "@tanstack/react-router"
import type { RetentionsModel } from "#contracts/teams/cockpit/retentions.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ShowRetentions } from "#web/screens/teams/cockpit/retentions/show.tsx"

export const Route = createFileRoute("/teams/dashboard/retention/")({
  loaderDeps: ({ search }) => search,
  loader: ({ location }) => loadScreen<RetentionsModel>(pathOf(location)),
  component: () => <ShowRetentions {...Route.useLoaderData()} />,
})
