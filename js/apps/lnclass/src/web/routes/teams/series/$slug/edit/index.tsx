import { createFileRoute } from "@tanstack/react-router"
import type { EditSeriesModel } from "#contracts/teams/series.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditSeries } from "#web/screens/teams/series/edit.tsx"

export const Route = createFileRoute("/teams/series/$slug/edit/")({
  loader: ({ location }) => loadScreen<EditSeriesModel>(pathOf(location)),
  component: () => <EditSeries {...Route.useLoaderData()} />,
})
