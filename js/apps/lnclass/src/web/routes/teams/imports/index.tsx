import { createFileRoute } from "@tanstack/react-router"
import type { ImportsModel } from "#contracts/teams/imports.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Imports } from "#web/screens/teams/imports/index.tsx"

export const Route = createFileRoute("/teams/imports/")({
  loader: ({ location }) => loadScreen<ImportsModel>(pathOf(location)),
  component: () => <Imports {...Route.useLoaderData()} />,
})
