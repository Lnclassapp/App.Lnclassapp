import { createFileRoute } from "@tanstack/react-router"
import type { SeriesModel } from "#contracts/teams/series.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { SeriesScreen } from "#web/screens/teams/series/index.tsx"

export const Route = createFileRoute("/teams/series/")({
  loader: ({ location }) => loadScreen<SeriesModel>(pathOf(location)),
  component: () => <SeriesScreen {...Route.useLoaderData()} />,
})
