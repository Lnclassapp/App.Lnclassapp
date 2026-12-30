import { createFileRoute } from "@tanstack/react-router"
import type { LevelPageModel } from "#contracts/catalog/level-pages.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { LevelPage } from "#web/screens/catalog/level-pages/show.tsx"

export const Route = createFileRoute("/niveaux/$slug/")({
  loader: ({ location }) => loadScreen<LevelPageModel>(pathOf(location)),
  component: () => <LevelPage {...Route.useLoaderData()} />,
})
