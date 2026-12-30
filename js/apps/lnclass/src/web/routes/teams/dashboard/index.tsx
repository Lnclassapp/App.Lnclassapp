import { createFileRoute } from "@tanstack/react-router"
import type { DashboardModel } from "#contracts/teams/dashboards.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { ShowDashboard } from "#web/screens/teams/dashboards/show.tsx"

export const Route = createFileRoute("/teams/dashboard/")({
  loaderDeps: ({ search }) => search,
  loader: ({ location }) => loadScreen<DashboardModel>(pathOf(location), { keepRefusals: true }),
  component: () => <ShowDashboard {...Route.useLoaderData()} />,
})
