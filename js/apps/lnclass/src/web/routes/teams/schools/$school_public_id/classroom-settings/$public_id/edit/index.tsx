import { createFileRoute } from "@tanstack/react-router"
import type { ClassroomSettingsModel } from "#contracts/teams/classroom-settings.ts"
import { loadScreen, pathOf } from "#web/lib/load-screen.ts"
import { EditClassroomSettings } from "#web/screens/teams/classroom-settings/edit.tsx"

export const Route = createFileRoute("/teams/schools/$school_public_id/classroom-settings/$public_id/edit/")({
  loader: ({ location }) => loadScreen<ClassroomSettingsModel>(pathOf(location)),
  component: Page,
})

function Page() {
  const { school_public_id: school, public_id: classroom } = Route.useParams()
  return <EditClassroomSettings {...Route.useLoaderData()} url={`/teams/schools/${school}/classroom-settings/${classroom}`} />
}
