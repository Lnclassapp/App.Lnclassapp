import { createFileRoute } from "@tanstack/react-router"
import type { HealthOverviewModel } from "#contracts/teams/health/overviews.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ShowHealth } from "#web/screens/teams/health/overviews/show.tsx"

export const Route = createFileRoute("/teams/dashboard/health/")({
  loaderDeps: ({ search }) => search,
  loader: ({ location }) => loadScreen<HealthOverviewModel>(pathOf(location), { keepRefusals: true }),
  component: () => <ShowHealth {...Route.useLoaderData()} />,
})
