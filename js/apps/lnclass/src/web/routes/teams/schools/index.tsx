import { createFileRoute } from "@tanstack/react-router"
import type { SchoolsModel } from "#contracts/teams/schools.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { Schools } from "#web/screens/teams/schools/index.tsx"

export const Route = createFileRoute("/teams/schools/")({
  loader: ({ location }) => loadScreen<SchoolsModel>(pathOf(location)),
  component: () => <Schools {...Route.useLoaderData()} />,
})
