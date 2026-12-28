import { createFileRoute } from "@tanstack/react-router"
import type { NewLevelModel } from "#contracts/teams/levels.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { NewLevel } from "#web/screens/teams/levels/new.tsx"

export const Route = createFileRoute("/teams/levels/new/")({
  loader: ({ location }) => loadScreen<NewLevelModel>(pathOf(location)),
  component: () => <NewLevel {...Route.useLoaderData()} />,
})
