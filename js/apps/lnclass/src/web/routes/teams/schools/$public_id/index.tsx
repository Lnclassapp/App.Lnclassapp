import { createFileRoute } from "@tanstack/react-router"
import type { SchoolModel } from "#contracts/teams/schools.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { School } from "#web/screens/teams/schools/show.tsx"

export const Route = createFileRoute("/teams/schools/$public_id/")({
  loader: ({ location }) => loadScreen<SchoolModel>(pathOf(location)),
  component: () => <School {...Route.useLoaderData()} />,
})
