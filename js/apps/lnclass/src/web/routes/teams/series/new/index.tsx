import { createFileRoute } from "@tanstack/react-router"
import type { NewSeriesModel } from "#contracts/teams/series.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewSeries } from "#web/screens/teams/series/new.tsx"

export const Route = createFileRoute("/teams/series/new/")({
  loader: ({ location }) => loadScreen<NewSeriesModel>(pathOf(location)),
  component: () => <NewSeries {...Route.useLoaderData()} />,
})
