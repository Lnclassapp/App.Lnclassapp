import { createFileRoute } from "@tanstack/react-router"
import type { SchoolConfirmationModel } from "#contracts/teams/schools.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { SchoolDeactivation } from "#web/screens/teams/schools/deactivation.tsx"

export const Route = createFileRoute("/teams/schools/$public_id/deactivation/")({
  loader: ({ location }) => loadScreen<SchoolConfirmationModel>(pathOf(location)),
  component: () => <SchoolDeactivation {...Route.useLoaderData()} />,
})
