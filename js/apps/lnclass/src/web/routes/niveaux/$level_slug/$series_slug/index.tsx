import { createFileRoute } from "@tanstack/react-router"
import type { SeriesPageModel } from "#contracts/catalog/series-pages.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { SeriesPage } from "#web/screens/catalog/series-pages/show.tsx"

export const Route = createFileRoute("/niveaux/$level_slug/$series_slug/")({
  loader: ({ location }) => loadScreen<SeriesPageModel>(pathOf(location)),
  component: () => <SeriesPage {...Route.useLoaderData()} />,
})
