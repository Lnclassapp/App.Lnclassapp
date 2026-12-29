import { createFileRoute } from "@tanstack/react-router"
import type { EditSchoolModel } from "#contracts/teams/schools.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditSchool } from "#web/screens/teams/schools/edit.tsx"

export const Route = createFileRoute("/teams/schools/$public_id/edit/")({
  loader: ({ location }) => loadScreen<EditSchoolModel>(pathOf(location)),
  component: () => <EditSchool {...Route.useLoaderData()} />,
})
