import { createFileRoute } from "@tanstack/react-router"
import type { SchoolConfirmationModel } from "#contracts/teams/schools.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { SchoolDeletion } from "#web/screens/teams/schools/deletion.tsx"

export const Route = createFileRoute("/teams/schools/$public_id/deletion/")({
  loader: ({ location }) => loadScreen<SchoolConfirmationModel>(pathOf(location)),
  component: () => <SchoolDeletion {...Route.useLoaderData()} />,
})
