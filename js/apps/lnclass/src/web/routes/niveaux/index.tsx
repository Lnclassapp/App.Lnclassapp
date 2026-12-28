import { createFileRoute } from "@tanstack/react-router"
import type { LevelPagesModel } from "#contracts/catalog/level-pages.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { LevelPages } from "#web/screens/catalog/level-pages/index.tsx"

export const Route = createFileRoute("/niveaux/")({
  loader: ({ location }) => loadScreen<LevelPagesModel>(pathOf(location)),
  component: () => <LevelPages {...Route.useLoaderData()} />,
})
