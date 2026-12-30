import { createFileRoute } from "@tanstack/react-router"
import type { EditLevelModel } from "#contracts/teams/levels.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditLevel } from "#web/screens/teams/levels/edit.tsx"

export const Route = createFileRoute("/teams/levels/$slug/edit/")({
  loader: ({ location }) => loadScreen<EditLevelModel>(pathOf(location)),
  component: () => <EditLevel {...Route.useLoaderData()} />,
})
