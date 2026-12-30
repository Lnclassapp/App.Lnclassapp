import { createFileRoute } from "@tanstack/react-router"
import type { LevelsModel } from "#contracts/teams/levels.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Levels } from "#web/screens/teams/levels/index.tsx"

export const Route = createFileRoute("/teams/levels/")({
  loader: ({ location }) => loadScreen<LevelsModel>(pathOf(location)),
  component: () => <Levels {...Route.useLoaderData()} />,
})
