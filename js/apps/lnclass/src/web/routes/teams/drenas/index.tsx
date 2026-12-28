import { createFileRoute } from "@tanstack/react-router"
import type { DrenasModel } from "#contracts/teams/drenas.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Drenas } from "#web/screens/teams/drenas/index.tsx"

export const Route = createFileRoute("/teams/drenas/")({
  loader: ({ location }) => loadScreen<DrenasModel>(pathOf(location)),
  component: () => <Drenas {...Route.useLoaderData()} />,
})
